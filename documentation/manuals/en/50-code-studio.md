# Chapter 50: Code Studio – the Development Environment in the Virtual Desktop

Code Studio is the development environment in the Virtual Desktop. You write code with language help, search and replace across the
whole project, work with Git, run programs in the terminal and let Aura help you. The code lives in a **workspace**: in a container that
AuraGo manages itself, or in a folder on another computer that you reach over SSH.

The container needs Docker on the AuraGo server.

## Contents
1. [Opening Code Studio](#opening-code-studio)
2. [Layout](#layout)
3. [Workspaces](#workspaces)
4. [One Search Field for Everything](#one-search-field-for-everything)
5. [Files](#files)
6. [Editor](#editor)
7. [Search and Replace](#search-and-replace)
8. [Git](#git)
9. [New Project](#new-project)
10. [Running, Terminal and Problems](#running-terminal-and-problems)
11. [Tests](#tests)
12. [Debugging](#debugging)
13. [Aura](#aura)
14. [HTML Preview](#html-preview)
15. [Settings](#settings)
16. [Keyboard Shortcuts](#keyboard-shortcuts)
17. [Privacy and Security](#privacy-and-security)
18. [When Something Goes Wrong](#when-something-goes-wrong)

---

## Opening Code Studio

Open **Code Studio** from the start menu. The first time, AuraGo starts the container. The very first start takes longer, because Docker
has to download the image. After that you see small sample files in Go, Python, C, JavaScript and TypeScript.

When no file is open, you see the **start page**. It shows:

- a field where you write a task for Aura,
- the files you opened last,
- **Run:** what can be run in the project,
- **Workspaces:** the container and your SSH folders,
- **Open tasks in the code:** places with `TODO` and `FIXME`, see [Tasks in the Code](#tasks-in-the-code).

Lists without content do not appear. The house in the left bar always takes you back to the start page.

The next time you open Code Studio, your tabs, the arrangement of the window and the open folders are back, separately for each
workspace.

## Layout

- **Title bar:** the menus and the switch between **Code**, **Debug** and **Review** on the left, the search field in the middle, Run and the
  buttons for the three areas around the editor on the right. In narrow windows the menus are behind one button.
- **Left sidebar:** Files, Search, Source Control, Tests, Debug and Tasks. You switch with the narrow bar on the far left. A second click on the same
  symbol closes the area.
- **Editor:** tabs, and below them the path of the file with the symbol at the cursor.
- **Bottom panel:** Terminal, Problems, Output, Ports, History, and the debug console while debugging.
- **Right sidebar:** Aura and Preview.
- **Status bar:** workspace, branch, errors and warnings, cursor position, indentation, language and language server. Most entries can
  be clicked.

**Code**, **Debug** and **Review** are three arrangements of the window. **Debug** shows the Debug view on the left and the debug console at the bottom, **Review**
shows Source Control on the left and the history at the bottom. When a program pauses in the debugger, the window turns to **Debug**, and back again afterwards.
Code Studio remembers what you move in each arrangement. Drag the edges of the areas to change their size, or choose an edge with the Tab
key and use the arrow keys.

**Zen Mode** (**Ctrl+K**) hides everything but the code.

In a narrow window and on a phone the sidebars lie over the editor, and menus open as a sheet at the bottom.

## Workspaces

A click on the entry on the far left of the status bar, or **File → Switch Workspace…**, shows the container and your SSH folders with
their state. You can open several Code Studio windows and use another workspace in each one.

### The Container

The container comes with Go, Python, Node.js, TypeScript, C and WasBas. It has **no network access** until you allow it under
**Config → Virtual Desktop → Code Studio → Allow network**. Only then can `go`, `pip`, `npm` and Git fetch something from the Internet.
A click on **Network off** in the status bar takes you there. When you have allowed it and come back to Code Studio, it asks whether it may
replace the container: a container that runs gets its network only that way. If you were about to clone, that goes on by itself afterwards.

When you do not use it for a while, AuraGo stops it (default: 30 minutes). The status bar shows until when it keeps running. An open
terminal keeps it awake. When it stands still, it starts again by itself as soon as you do something, and what you wanted goes on afterwards.

When the container no longer fits the settings, for example because you changed the network access, Code Studio asks before it replaces it.
Everything in `/workspace` stays. Running programs end, and what you installed outside of `/workspace` is gone.

### A Folder over SSH

**File → Connect to SSH Folder…** takes you through the steps:

1. Choose a computer, or add one with **New computer**. **Test connection** checks the access.
2. The first time, Code Studio shows the **fingerprint** of the computer and the command that displays it there. Paste the answer into the
   field, and Code Studio compares both. Trust the computer only when they are the same.
3. Choose the folder and open it.

AuraGo keeps the password or key in its vault. When a known computer answers with another key, Code Studio does not open it and shows how to
forget the old key if you know the reason.

Until the connection stands you go on working in the old workspace, or call it off with **Cancel**. A file from the desktop or the file manager
always opens in a window with the files of this computer.

In an SSH folder, Git, language servers and tools come from the other computer. Code Studio cannot use what is missing there.

## One Search Field for Everything

**Ctrl+P** opens the search field in the title bar. It finds files, symbols and commands, and a sign at the beginning narrows the search:

| Beginning | Searches |
|---|---|
| none | files, symbols and commands |
| `>` | commands (also with **Ctrl+Shift+P** or **F1**) |
| `@` | symbols in the open file |
| `#` | symbols in the whole project |
| `:` | a line, for example `:42` |

Project symbol search shows how many repositories it has searched. It checks up to eight at a time.
Try a more specific name if results are partial.

**Enter** opens the hit, **Ctrl+Enter** opens it beside the current file. **Shift+Enter** sends your input to Aura as a question. When a
command is not possible right now, the reason stands beside it.

## Files

- **One click** shows a file in a preview tab, whose name is in italics. The next click replaces it. A **double click** or a change keeps the
  tab open.
- **New files, new folders and new names** are typed directly in the tree. `folder/file.go` creates the folder as well.
- **Moving:** Drag files to another folder in the tree. Select several with Ctrl or Shift.
- **Copying:** **Ctrl+C** and **Ctrl+V** copy files and folders in the tree, **Ctrl+X** cuts them, **Shift+Alt+↓** duplicates them. You can also
  hold **Ctrl** while you drag. All of it is in the context menu too. You can paste in every window with the same workspace. When something is missing
  from the copy, a message names the files.
- **Uploading:** Drag files from your computer into the tree, or use **File → Upload**. If the name exists, Code Studio asks: replace, keep both
  or skip.
- **Downloading:** In the context menu of a file or folder. A folder comes as a ZIP, with its Git history if you want it.
- **Filtering:** Just start typing in the tree, or use **Go to → Filter files**.
- **Show only this folder** in the context menu makes a folder the root of the tree. **Search in this folder** limits the search to it.

Colours and letters in the tree show the state in Git: `M` changed, `U` new, and a folder has the colour of its files.

Two sections stand below the tree. The **Outline** lists the functions and types of the open file and follows the cursor. The **Timeline** shows the
commits of the file and its saved versions.

### Images, PDF and Other Files

What is no text opens in a viewer of its own:

- **Images:** The mouse wheel or two fingers zoom, dragging moves the picture. **0** shows all of it, **1** its actual size. For an SVG,
  **Show source** leads to the text.
- **PDF, sound and video** are shown or played in the tab, as far as the browser knows the format.
- **Binary files:** Code Studio says what it is and shows the first bytes. **Very large texts** and texts that are not written in UTF-8 are
  for reading only, the large ones only their beginning.

### Markdown Page and Table

**Ctrl+Shift+V** or the eye above the editor shows the finished page beside a Markdown text, and a table beside a CSV or TSV file. Both follow
the text while you type.

- In the page you can tick off tasks. Links to files of the project open in the editor. Text and page scroll together; the settings can
  switch that off.
- Code Studio loads pictures from the Internet only when you allow it. Otherwise the other server would know that you are looking at the file.
- In the table, a click on the head of a column sorts. That does not change the file.

A preview never runs anything that stands in the file.

### Earlier Versions

With every save, AuraGo keeps a version of the text, also when Aura has changed the file. You find them in the **Timeline**.

- A click on a row compares the version with the file as it is now, a click on a commit shows what it changed. On the right is the
  file itself: you can go on writing there, or bring back only the lines of one change with the arrow beside it.
- **Restore this version** above the comparison brings the whole old text back. When the file is open, it goes into the editor, and **Ctrl+Z** takes it out again.
- Up to 100 versions per file are kept for 30 days. When a file has none, the timeline says why.
- **File → Local history** deletes the versions of a file or of the whole workspace. You can switch the history off in the settings under
  **Files**. Delete it when a password once stood in an ordinary file.

### Bringing Back What Was Deleted

After deleting, discarding and replacing, a notice offers **Undo**. Later you can use **Edit → Undo the last deletion, discard or replace**. The
question before a deletion tells you in advance what **cannot** come back:

- images and other binary files,
- files above 1 MB,
- files with credentials, for example `.env` or private keys,
- more than 200 files at once,
- the commits of a Git repository whose folder you delete.

## Editor

- **Language help** is there for Go, TypeScript and JavaScript, Python, C and C++, and WasBas: errors while you type, suggestions, going to the
  definition with **Ctrl+Click**, references, renaming and quick fixes (see [Understanding Code](#understanding-code)). The status bar shows whether the language server is running. All other files
  get colours and an outline as far as Code Studio knows the language.
- **Splitting:** **View → Split Right** or **Split Down** shows two files, or two places of the same file, side by side.
- **Dragging tabs:** Drag a tab onto the editor. Areas show where it will go: here, on the right or below. When the editor is split already, it goes into
  the half you drag it to. In the tab bar you change the order. On a touch screen, hold the tab for a moment and then move it. Let go without a
  move, and its menu opens. **Esc** cancels.
- **Finding:** **Ctrl+F** searches in the file, **Ctrl+H** replaces. The hits are also marked on the scroll bar.
- **Indentation:** Code Studio takes spaces or tabs from the file. A click on the entry in the status bar changes it.
- **Font size:** **Ctrl** and the mouse wheel, **Ctrl++**, **Ctrl+-** and **Ctrl+0**.
- **Formatting:** **Shift+Alt+F** for Go, JavaScript, TypeScript and WasBas.

A dot on the tab means: not saved yet. When a file has changed on disk while you are writing in it, Code Studio overwrites nothing. A bar above the text
lets you compare both versions, load the one from disk or overwrite it. A window with unsaved files asks before it closes.

### Unsaved Text

When the browser crashes or you load the page again, your text is back: about a second after you type, the browser keeps an encrypted copy, also of the
message for a commit. The text comes back as unsaved, and a message offers **Discard**. When the file has changed in the meantime, Code Studio
asks you as it always does.

- The copies are only in this browser. They go as soon as you save or discard, at the latest after 30 days. Together they take 50 MB at most;
  above that the oldest go first.
- They can only be read while you are signed in: AuraGo hands out the key after you sign in, and the browser does not store it. The names of your open
  files are encrypted, too. The copies stay when you sign out and are back after you sign in again. Under **Settings → Files** you delete all of
  them or switch them off.
- Without encryption the browser keeps nothing. That is so when you open AuraGo in your network with `http://` instead of `https://`, when AuraGo has no
  vault, and while the Virtual Desktop is read-only. Your text and your open tabs then stay only until you leave the page. The settings name the
  reason, and the browser asks before you leave.
- Save manually when a protected name such as `.env` or a detected private key prevents a new browser copy.
- The status bar shows whether the file is saved, waiting for a backup, backed up in the browser or excluded from recovery.

Use **File → Local history → Recovery center** or click the save status to search by file or task.
Compare drafts, local versions and Aura checkpoints. The list includes up to 200 matching server entries and this browser's drafts.
When several drafts exist, the others stay available. **Save a copy** creates a separate file in the same folder.
**Discard** removes only the confirmed draft.

JSON formatting preserves the order of keys, duplicate keys and the exact spelling of numbers.

### Understanding Code

All of this comes from the language server. Without it you keep the colours, the outline and the search for symbols in the file. What a server cannot
do is grey in the **Go** menu, and the hint names the reason.

- **Counted references:** Above functions and types you see how often they are used. A click on the number shows the places. Saving counts again.
- **Hints in the code:** The name of the parameter stands in small letters in front of a value, for example `limit:`. The settings can show types as
  well. Hints are not part of the text and are never saved.
- **Definition, implementation, type:** **F12** goes to the definition, **Ctrl+F12** to the implementation, **Go → Go to Type Definition** to the type.
  With several targets you choose from a list. **Alt+←** leads back.
- **Calls:** **Shift+Alt+H** shows at the bottom who calls the function at the cursor and what it calls itself. You can open every row further, and
  Enter goes to the place.
- **Symbols in the project:** **Alt+T** searches functions and types in all files.

You switch hints and numbers off under **View** or in the settings.

## Search and Replace

**Ctrl+Shift+F** searches all files. The hits appear while you type, grouped by file. Beside the field you switch on upper and lower case, whole words
and regular expressions. Behind the three dots you limit the search to certain files or leave some out, for example `*.go` or `docs/`.

**Ctrl+Shift+H** opens the field for replacing. You see beforehand what changes, and replace one hit, one file or everything. In open files Code
Studio only changes the text in the editor. Without automatic saving you save them yourself. It leaves out files that have changed since the search, and names them.
Indentation counts too. With partial results you can still replace individual matches. Narrow the search before replacing a whole file or all matches.

### Tasks in the Code

**View → Tasks in the code**, or the symbol with the check marks in the left bar, collects all comments that begin with `TODO`, `FIXME`, `HACK` or `XXX`,
grouped by file. `TODO(mia): draw the map again` becomes the task "draw the map again" with the name before it.

- A click on a task opens the place. The arrow keys go through the list, and the space bar shows the place while you stay in the list. **Go to → Next task in
  the code** goes on even when the list is closed.
- At the top you switch single tags off and on. **Ctrl+Click** shows only that one. The filter field searches in text, name and path.
- In the context menu, **Let Aura do it** hands the task to Aura. You see the text before you send it.

After saving, Code Studio reads only that file again. In a Git repository, files that Git ignores are left out. Without Git, tasks from generated files can be
among them, and the view tells you so. You choose the tags in the settings under **Files**.

## Git

**Ctrl+Shift+G** opens Source Control. If the folder has no repository yet, you create it there.

- **Staging:** Move over a file and use the plus. A click on the file shows its changes.
- **Comparing:** The old version is on the left, the new one on the right. The button for one or two columns is above them; a narrow pane always has
  one. When the new version is your file, you write right into it. It is the same text as in the editor, also for **Ctrl+S** and **Ctrl+Z**. At each
  change you stage exactly this one, unstage it or bring back the old lines. **Alt+F5** goes to the next change, and at the end of a file to the next
  file. Equal lines are folded, a click shows them. Under **Git** in the settings you choose how comparisons look and whether white space counts.
- **Other comparisons:** **Compare with…** in the menu of a file sets two files side by side. **Compare with saved** in the menu of a tab shows what
  you have changed since the last save. When something else has changed the file, **Compare** in the message leads there: bring single
  places from the disk into your text, then overwrite.
- **Changed lines:** In the editor, marks beside the line numbers show what differs from the last commit: green for new lines, blue for changed ones and
  a small wedge where lines were deleted. Staged changes are drawn hollow. A click on the mark or **Alt+F5** shows the old lines in place. From there you
  stage or discard exactly this change. **Ctrl+Z** brings back what you discarded. Code Studio saves the file before it stages a change.
- **Committing:** Write a message and press the button below it. It always says what it does, for example **Commit 2 files**. When nothing is staged, it
  asks whether all changes belong in the commit. The button with the spark beside it lets Aura suggest the message. If you have written something
  already, the suggestion stands below it, and only **Use it** puts it in.
- **After that** the same button offers the next step: push, pull, sync or publish the branch. Code Studio asks before the first push to a branch.
  Check the remote, destination and outgoing commits. If the destination or local commit changes during fetch,
  sync stops so you can review the new state before starting again.
- **Review:** The magnifier with the spark beside **Staged** and **Changes** lets Aura read these changes. What she notices stands in the **Review** area
  and as a spark beside the line. A click on it shows the finding with **Fix**, **Ask** and **Hide**. The findings move with their line and say when you have
  changed it since then. Aura changes nothing while she reads.
- **Pull request:** **Prepare from this branch** lets Aura write a title and a text. Change both as you like. The button below copies the text and opens the
  page of GitHub, GitLab or Gitea. You create the pull request there yourself.
- **Branches:** A click on the branch in the status bar switches it or creates a new one.
- **Stashes:** **Stash changes** puts your changes aside. The list below the files brings them back.
- **Merge and rebase** are in the menu of the view (**…**) and in the context menu of a commit. Before it begins, Code Studio says which commits come in
  or are made anew, and warns you when some of them are already on a server.
- **Cherry-pick and revert:** Choose one or more commits in the history, with **Ctrl** or **Shift**. The context menu takes their changes over into your
  branch, or takes them back with new commits.
- **Conflicts:** When one of these steps stops at conflicts, the view shows the files concerned and the buttons to continue, leave the commit out or abort. A click on a file opens
  it in the editor. Both versions are coloured there and named after their branches. Above each conflict you keep one, the other or both, or you compare
  them side by side. You can also change the text by hand. The bar above the editor counts what is left. When nothing is left, press **Mark as resolved**.
  If one side has deleted the file, you choose there whether it stays.
- **History:** The **History** area at the bottom draws the commits of all branches as a graph, with their branches and tags. The open circle is the
  current commit, your uncommitted changes stand above it. A click shows a commit beside the list: message, files and parents. A click on a file opens
  its change. A right click on the commit checks it out or creates a branch or tag there.
- **Finding commits:** The magnifier in the history searches messages and hashes and filters by author and branch. **File history** in the menu of every
  file shows only its commits. **Esc** shows all of them again.
- **Correcting the last commit:** In the menu of the view (**…**), **Amend last commit** brings the message back into the field and adds the staged
  files. **Undo last commit** takes the commit apart, and its files stay staged. Both work only while no server has the commit.
- **Tags and remotes** are in the same menu.
- **Programs of a project:** A repository can make Git start programs of its own. Code Studio shows you their commands and starts them to show changes only
  when you allow it. Allow only what you know. Until then a file can look changed that is not. When you stage, switch or commit, Git starts them as in the terminal,
  also without this permission. When the commands change, Code Studio asks again, but not when a script changes that they start. You change your answer at the top of
  source control. When the repository reads a file with more Git settings, that file is in the list as well. It can change at any time and name new programs, so
  Code Studio shows no changes at all until you agree. A permission ends when you delete, move, replace or create its folder in Code Studio.
- **Author of a line:** When the caret rests, the text behind the line says who changed it, when and in which commit. A click on it shows the commit.
  **Git: Toggle Blame** writes that to the left of all lines.

If the workspace contains several repositories, you choose the active one in the head of the view. It follows the open file.

Code Studio contacts another server only when you ask for it. From the container that works only with network access allowed.

## New Project

**File → New project…** creates a small finished program that runs at once and has tests. You can choose a web service in Go, a web app without packages, a
Python program, a desktop app for AuraGo and a program in WasBas. You enter a name and can have a Git repository created with it. After that a card names the
next steps: start, test, open the files.

The **desktop app** is on your desktop at once, with a window of its own. After a change you use **Publish and open** in the menu beside the Run button. If the
app then asks for more rights than before, you see them and decide.

**File → Clone repository…** brings a repository from an HTTPS or SSH address. You can go on working meanwhile. Nothing in it starts by itself. If the server
needs a login, or SSH does not know it yet, Code Studio prepares the command in the terminal, and you send it off there yourself. That is the only place where
you enter credentials. The container needs network access for cloning.

## Running, Terminal and Problems

The green arrow in the title bar starts what stands beside it. The arrow pointing down shows the choices: the open file, scripts from `package.json`, targets
from the `Makefile`, programs below `cmd/` and your own launch entries. A click on an entry only chooses it, the small triangle beside it starts it. **F5** saves
all changed files first and then starts the chosen entry. If that is running already, F5 starts it again. **Shift+F5** stops it.

The open file can be run with Go, Python, JavaScript, TypeScript, C and WasBas, and with Rust after you have set that up.
A shell script runs with the shell and the options of its first line (`#!/bin/bash -e`), and with `bash` when it has no such line.
A Go file starts the program of its folder with all the files that belong to it. With a file of tests, its tests run.

Every program you start has a row of its own in the terminal at the bottom. It goes on when you reload the page or close the window, and you find it again the
next time. When it ends, whatever it has started in the background ends with it. If it has crashed, the reason stands above its output and the place under **Problems**, and **Fix with Aura** passes both on.

### Launch Entries

**New launch entry…** in the menu beside the Run button saves a command with its folder and environment variables. You also decide what happens when it is
running already and when a port answers. The entries are in `.code-studio/run.json` in the project, and so in the repository too. Do not enter passwords there.

Before the first start of an entry that comes from the project, Code Studio shows its command, folder and variables. If the entry has changed since you last
started it, Code Studio asks again.

### When Something Is Missing

If packages, a virtual environment or a tool are missing, you see that before the start, together with the command that installs them. It runs only when you
click. **Run → Tools of the workspace** shows what is there and what the project needs. You can set up Rust there, which is not part of the container. The
container has no `sudo`, bun, uv or Poetry.

If there is a newer image for the container, Code Studio offers **Renew workspace…**. Your projects stay. Programs, logins and SSH keys that you have put
outside of `/workspace` are lost.

### Servers and Ports

When your program starts a server, Code Studio reports the port and shows the page in the right sidebar. The tab **Ports** at the bottom lists all of them. The
preview reloads as soon as the server answers again after a restart.

The page runs isolated from AuraGo. Depending on how you have opened AuraGo, logins, stored data and web workers do not work in the preview. The small **i** gives
the reason and the way to a complete preview. `alert()` and `print()` show their windows only in a browser tab of their own. The port itself is not open in the
network, you reach the page only through AuraGo.

### Terminal, Problems and Output

- **Terminal** (**Ctrl+\`**): Several terminals stand in a list beside it, and you can rename and split them. **Ctrl+Click** on a file path in the output opens
  the file. Code Studio shows text of several lines before pasting it if the shell would run it at once. When the connection ends, the reason stands in the
  terminal.
- **Problems** (**Ctrl+Shift+M**) collects what language servers and checks report, grouped by file. **Run Checks** starts the tools of the language, for example
  `go vet` or `tsc`. **F8** goes to the next problem. **Fix it with Aura** is there at every problem, in the menu at the line (**Ctrl+.**) and for the output of
  a check that has failed.
- **Output** (**Ctrl+Shift+U**) shows what checks and formatters have written.

## Tests

The flask in the left bar shows the tests of the project, grouped by file. Code Studio finds them in Go, JavaScript and TypeScript (Node, Vitest, Jest), Python
(pytest, unittest) and Rust.

- **F4** runs the test at the cursor, **Shift+F4** repeats the failed ones. Above every test in the code there is a button for it.
- When a test fails, the expected and the actual value stand at the line, and side by side on the page of the test, together with a comparison, the place and
  **Fix with Aura**.
- **Run tests on save** starts the tests that belong to a file every time you save it.
- **No result** means that the test is in the code, but the tool has not named it in this run.

## Debugging

Code Studio debugs Go, Python, JavaScript and TypeScript. The program pauses where you want it to, and you see what its variables hold.

### Debugging a Program

- Click to the left of a line number. The red dot is a **breakpoint**. Then click the bug in the title bar or press **Ctrl+Shift+F5**. The bug debugs what the Run
  button would run. The arrow beside it and **Run → Choose what to debug…** show everything that can be debugged, and the reason for the entries that cannot.
- **Debug the test at the cursor** is in the menu of a test and in the view **Tests**.
- If you have set no breakpoint, the Debug view offers **Stop at the start**.

Code Studio saves all changed files before the start. It compiles Go programs specially for the debugger, and the first time this takes longer. Two programs of a
workspace can be debugged at the same time, and four in all of AuraGo.

**A program has no input while it is debugged.** If it asks for something in the terminal, it gets no answer. Start it without the debugger for that. WasBas
programs cannot be debugged.

### Breakpoints

| Key | Effect |
|---|---|
| `F9` | Set or remove a breakpoint in the line |
| `Shift+F9` | Edit the breakpoint |

With the right mouse button on a line number, or a long press on a phone, you decide more:

- **Condition:** the program pauses only when the expression is true, for example `price > 100`.
- **Count:** `5` pauses only the fifth time, `>8` from the ninth time on, `%4` every fourth time.
- **Log text:** the text goes to the debug console, and the program runs on. Write values in curly brackets: `The price is {price}`.

The Debug view lists all breakpoints. There you switch them off one by one or all together, set one on the name of a function, and decide with **Stop at
errors…** whether the program pauses at errors too. An empty circle means that the program does not stop here. The tooltip gives the reason.

### Step by Step

| Key | Effect |
|---|---|
| `F5` | Run on to the next stop |
| `F10` | Run this line and pause in the next one |
| `F11` | Go into the function that is called in the line |
| `Shift+F11` | Run the rest of the function and pause after it |
| `Ctrl+F10` | Run on to the cursor |
| `Ctrl+Shift+F5` | Restart |
| `Shift+F5` | End |

If your browser uses **F11** itself, use **Ctrl+F11** or the buttons of the bar.

When the program pauses, the Debug view on the left shows the **Variables**, your expressions under **Watch** and the **Call stack**. A click in the call stack
shows the values at that place. With **F2** you change a value, and the program goes on with it. In the **Debug console** at the bottom you read the output and
evaluate expressions. Both can change something in the program, because it is really running.

**Explain this stop** gives Aura the place, the call stack and the values you see. Passwords and keys that Code Studio recognizes are covered.

The debuggers are part of the container. For an SSH folder they have to be installed on the other computer. If one is missing, Code Studio names the command for it.

### Values in the Code While Debugging

When a program pauses, its line has a golden ground. Behind the lines before it you see what the variables hold. These are the values that the
Debug view has loaded: with that view closed there are none in the code either. You can switch this off in the settings with **Show values in
the code**.

- When the pointer rests on a name, Code Studio shows its value, to be opened further. On a phone you tap the name. It asks only for names and
  their fields, never for a call or an assignment. Even so, reading can run code when a field is a function in truth, such as a getter in
  JavaScript or a `@property` in Python.
- The bar in the editor has the buttons to continue and to step. Hold a step down to go on line by line.
- When the program crashes, a card with the message stands below the line. **Fix it with Aura** suggests a change.
- The source of libraries opens for reading. You can set breakpoints there as well.

## Aura

**Ctrl+Shift+A** opens Aura in the right sidebar. Write a task, or use one of the ready-made ones: **Explain**, **Generate Tests**, **Generate Comments** and
**Refactor**. Aura can read and change files in the workspace and run commands. You see every step, and you answer her questions right in the conversation.

- The open file and your selection go along with your message. The chip above the field shows that. A click on it leaves the file out.
- You can copy the code of an answer or insert it at the cursor. With **Refactor** and **Generate Comments**, **Apply** replaces the place in the editor.
  **Ctrl+Z** takes it back.
- **Stop** ends the answer. What has already happened stays.

### What Aura Has Changed

When Aura has changed files, a card in the conversation shows which ones.

- **Review** opens each file as a comparison with the state before the task. You can take back single changes there.
- **Keep** settles it.
- **Reset** brings the files back to the state before the task. Files that were created are deleted, deleted ones come back. The menu of a row does that for
  one file alone.

What you have written yourself does not get lost. Text that is not saved stays in its tab. If you have changed a file after the task, Code Studio asks, and puts
your version into the timeline first. If there can be no copy of a file, for example because it is too large, it stays as it is until you tick it. When a file
cannot be reset, the reason stands in its row.

### The Language Model

You choose the language model of Aura in the settings. The choice applies to the assistant on the whole desktop.

## HTML Preview

**Ctrl+Shift+V** shows the open HTML file in the right sidebar and reloads it after you save. You can choose the size of a phone, a tablet or a screen, and open
the page in a browser tab of its own. When the page reports errors, they stand below it, and **Ask Aura** prepares them as a task.

The page runs isolated: it reaches neither your login nor other windows. A single file may be up to 25 MB.

## Settings

**Ctrl+,** opens the settings as a tab. They take effect at once, can be searched, and can be reset one by one or all together.

| Section | What you set |
|---|---|
| Appearance | color theme of the code, font, size, line height and density |
| Editor | indentation, tab size, word wrap, marks for changed lines, who wrote a line, code intelligence, hints in the code and the number of references |
| Files | auto save, keeping unsaved text, format on save, trim whitespace at line ends, finish the last line, tags of tasks in the code, local history, SVG files, the background of pictures and scrolling together |
| AI | the language model of Aura, and what she gets to see |
| Keyboard | the overview of all keyboard shortcuts |

The colours around the code come from the theme of the desktop.

## Keyboard Shortcuts

**?** shows all shortcuts with a search, as they stand on your keyboard. This table is for an English keyboard.

| Key | Effect |
|---|---|
| **Search field and navigation** | |
| `Ctrl+P` | Go to File |
| `Ctrl+Shift+P`, `F1` | Command Palette |
| `Ctrl+Shift+O` | Go to Symbol in File |
| `Alt+T` | Go to Symbol in Project |
| `Ctrl+G` | Go to Line |
| `Alt+←`, `Alt+→` | Back, forward |
| `F8`, `Shift+F8` | Next, previous problem |
| `F12`, `Ctrl+F12` | Go to definition, to implementation |
| `Alt+F5`, `Shift+Alt+F5` | Next, previous change since the last commit |
| `Shift+F12` | Find All References |
| `Shift+Alt+H` | Show Calls |
| **Files and tabs** | |
| `Ctrl+Alt+N` | New File |
| `Ctrl+O` | Open File |
| `Ctrl+S` | Save |
| `Alt+W` | Close tab |
| `Shift+Alt+T` | Reopen closed tab |
| `Ctrl+Shift+E` | Switch tabs |
| `F2`, `Del` | In the tree: rename, delete |
| `Ctrl+C`, `Ctrl+X`, `Ctrl+V` | In the tree: copy, cut, paste |
| `Shift+Alt+↓` | In the tree: duplicate |
| **Editing** | |
| `Ctrl+Z`, `Ctrl+Y` | Undo, Redo |
| `Ctrl+F`, `Ctrl+H` | Find, replace in the file |
| `F3`, `Shift+F3` | Next, previous match |
| `Ctrl+Shift+F`, `Ctrl+Shift+H` | Search, replace in all files |
| `Ctrl+F3`, `Ctrl+Shift+F3` | Next, previous search result |
| `Ctrl+/` | Toggle line comment |
| `Ctrl+D` | Select the next equal place |
| `Ctrl+Click` | Go to the definition while the language server is running, otherwise add a cursor |
| `Alt+Click` | Add a cursor |
| `Alt+↑`, `Alt+↓` | Move line |
| `Shift+Alt+↑`, `Shift+Alt+↓` | Copy line |
| `Ctrl+Shift+K` | Delete line |
| `Ctrl+Shift+[`, `Ctrl+Shift+]` | Fold, unfold |
| `Shift+Alt+F` | Format Document |
| `F2`, `Ctrl+.` | Rename Symbol, Quick Fix |
| **View** | |
| `Ctrl+B`, `Ctrl+J`, `Ctrl+Alt+B` | Left sidebar, bottom panel, right sidebar |
| `Ctrl+Shift+G` | Source Control |
| `Ctrl+Shift+A` | Aura |
| `Ctrl+Shift+V` | Preview for HTML, Markdown, CSV and SVG |
| ``Ctrl+` `` | Terminal |
| `Ctrl+Shift+M`, `Ctrl+Shift+U` | Problems, Output |
| `Ctrl+\` | Toggle Split Editor |
| `Ctrl+K` | Zen Mode |
| `Ctrl++`, `Ctrl+-`, `Ctrl+0` | Larger, smaller, reset font size |
| `Ctrl+,` | Settings |
| **Running** | |
| `F5`, `Shift+F5` | Start or restart what is chosen, stop it |
| `F4`, `Shift+F4` | Run the test at the cursor, repeat the failed tests |
| `Ctrl+Shift+F5` | Debug |
| `F9`, `Shift+F9` | Set or remove a breakpoint, edit it |
| `F10`, `F11`, `Shift+F11` | While debugging: step over, into, out |
| `Ctrl+F10` | While debugging: run on to the cursor |

In the terminal the keys belong to the shell. `Ctrl+J`, `Ctrl+P`, `F5`, the zoom, the key of the terminal and nearly everything with Ctrl and Shift or Ctrl and
Alt still work there. On a Mac, use the Command key where Ctrl stands here.

## Privacy and Security

- **The container** has no access to Docker and no special rights. The network is off until you allow it.
- **Nothing starts by itself.** Code Studio runs nothing from a project that you have not started. Before the first start of an entry from
  `run.json` you see what it runs.
- **Credentials in the output** of a program are covered by Code Studio before Aura gets to see them, as far as it recognises them.
- **What Aura sees:** Your message, the open file and your selection go to the language model you chose. If it runs at a provider on the Internet, that provider
  sees them too. The file tools do not hand out files with credentials, for example `.env` or private keys. For a review, a commit message
  or a pull request the changes in question go along, without such files. A shell command that Aura runs can still print them. What she must never see does not
  belong in the workspace.
- **Credentials** for SSH are in the vault of AuraGo, not in the browser.
- **Unsaved text** is in your browser as an encrypted copy (see [Unsaved Text](#unsaved-text)). Whoever uses your browser can read it only while you are
  still signed in.
- **Read-only:** In a read-only Virtual Desktop you can read and search. Saving, the terminal, running, Aura and everything that changes Git are locked.

## When Something Goes Wrong

- **The container does not start:** Is Docker running on the AuraGo server? In a Docker installation the socket proxy has to allow pulling images and running
  commands, see [Docker installation](../../docker_installation.md). The bar at the top names the reason. **Try again** starts it once
  more, and you can use SSH folders meanwhile.
- **`npm install`, `pip install` or Git find no server:** Network access is off. The status bar then shows **Network off**. A click on it leads to
  the setting, or to replacing the container when access is already allowed.
- **No suggestions while typing:** Click on the language server in the status bar. The reason stands there. In an SSH folder it has to be installed on the other
  computer.
- **A command is grey:** Move the mouse over it. The hint names the reason.
- **Aura does not answer:** Check under **Config** whether a provider for the language model is set.
- **Copying does not work:** The browser only allows it over HTTPS or on `localhost`.

## References

- [Chapter 4](04-webui.md) — the Virtual Desktop and the app overview
- [Chapter 7](07-configuration.md) — configuration and providers
- [Chapter 14](14-security.md) — permissions and read-only mode
- [Chapter 38](38-wasbas.md) — the WasBas language
- [Docker installation (deep dive)](../../docker_installation.md) — container and socket proxy

---

**Previous Chapter:** [Chapter 49: HomeDash](./49-homedash.md)
