# WasBas Handbook — Part M5: Part I, Getting started

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the complete content of Part I, Getting started, in the approved style of the M4 sample (Part 0 H-18), with every example proven on the interpreter.

**Architecture:** Part 0 §20.3. Each task writes one Markdown file of the handbook, lists it in `manual.json`, builds the text outputs and screenshots without the PDF (`--no-pdf`, M4b B1), runs the manual tests and commits. The last task builds the PDF of the part (H-20). The Markdown below is byte-identical to the files the dry run built and proved; this plan was generated from them by `C:/disposable/wasbas/manual/m5plan/gen-content-plan.mjs`.

**Tech Stack:** Markdown with the handbook extensions (Part 0 §4), `node scripts/wasbas-manual/build.mjs`, Go tests in `internal/wasbas/manual`, Git Bash.

**Files:**
- `documentation/wasbas-manual/en/01-welcome.md`: Chapter 1, Welcome to WasBas
- `documentation/wasbas-manual/en/02-ide.md`: Chapter 2, The WasBas IDE
- `documentation/wasbas-manual/en/03-first-program.md`: Chapter 3, Your first program
- `documentation/wasbas-manual/en/04-variables.md`: Chapter 4, Variables and values
- `documentation/wasbas-manual/en/05-input.md`: Chapter 5, Asking the user
- `documentation/wasbas-manual/en/06-decisions.md`: Chapter 6, Making decisions
- `documentation/wasbas-manual/en/08-drawing.md`: Chapter 8, Drawing on the screen
- `documentation/wasbas-manual/en/09-moving-pictures.md`: Chapter 9, Moving pictures
- `documentation/wasbas-manual/en/10-first-game.md`: Chapter 10, Your first game
- `documentation/wasbas-manual/manual.json`: the part's chapter list
- `ui/wasbas-manual/**`: generated outputs (HTML fragments, JSON, screenshots, `build.json`, and in the last task the PDF)

---

## Part 0 change requests

None.

**Rules for the executor:** apply every File/Edit block with `C:/disposable/wasbas/plan-dryrun/apply-step.mjs`, never by retyping; run each command from the repo root; stop and report on any build error or failing test; commit only with `commit-paths.sh` (Part 0 §14). Other sessions commit to main in the same checkout.

### Task M5-1: Chapter 1, Welcome to WasBas

**Files:**
- Create: `documentation/wasbas-manual/en/01-welcome.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 1**

File: `documentation/wasbas-manual/en/01-welcome.md`
`````markdown
---
id: welcome
title: Welcome to WasBas
summary: What WasBas is, who this handbook is for, how the book is organized, and the conventions it uses.
---

Welcome to the *WasBas Handbook*. This book teaches you WasBas, a programming language that you write in the WasBas
IDE, the development environment that comes with AuraGo. You can read the book from the first page to the last, or
you can look things up when you need them. Both ways work, and this chapter shows you how the book is built so that
you can pick the way that suits you.

## What WasBas is

WasBas is a *dialect* of BASIC. A dialect is a version of a language with its own details. BASIC is one of the oldest
and most widely taught programming languages. Its statements read close to English, and a beginner can write a useful
program on the first day.

WasBas has three parts that work together:

- **The language.** You write a *program* as a list of statements, and the computer carries them out one after
  another. The language takes its core from QBasic and FreeBASIC, and it adds modern features such as classes,
  lambdas, collections and exceptions. A library adds graphics, sound and input from the keyboard, the mouse and
  gamepads.
- **The compiler.** WasBas checks your program and turns it into *WebAssembly*, a compact code format that web
  browsers run. The compiler reports every problem it finds before the program runs. The AuraGo agent uses the same
  compiler.
- **The IDE.** The WasBas IDE is the window in which you write, check, run and save your programs. The IDE runs
  inside the AuraGo desktop. Your program runs in a separate runner frame. The frame has no access to your AuraGo
  session, its storage or its API. The IDE hands the program the files it loads, such as images and sounds.

You do not need experience with another language to start. The first chapters explain every idea in small steps,
and each step comes with a program you can run.

## Who this handbook is for

The handbook has three kinds of reader:

- **Beginners** read Part I, from the first chapter to the last. Every idea appears in a small program, and every
  program shows what it prints. No chapter uses an idea that it has not explained before.
- **Readers of QBasic or Visual Basic** can start with any chapter that interests them. Look for the QBasic and VB
  notes in the book. They point out where WasBas keeps the old behavior, and where it does something different.
  Appendix E lists the differences in one place.
- **Programmers who know other languages** can use Part II and Part IV to learn the language, and the Reference
  (Part V) to look up any keyword, builtin, class or error.

## How the book is organized

The book has five parts and a set of appendices. The chapters inside a part build on each other, and each part
goes a step further than the one before it:

- **Part I, Getting started** (chapters 1 to 10). Your first programs, variables, input, decisions, loops, drawing,
  moving pictures and a small game. Part I introduces the language in small steps.
- **Part II, The language** (chapters 11 to 22). Program structure, types, operators, control flow, procedures,
  arrays, strings, math, user-defined types, data, modules and errors.
- **Part III, Graphics, sound and input** (chapters 23 to 31). The screen, drawing commands, text, images, the
  camera, sound, input devices and time. The last chapter builds a complete game.
- **Part IV, Advanced** (chapters 32 to 40). Classes, inheritance, interfaces, enums and operators, lambdas, generics,
  collections, exceptions and performance.
- **Part V, Reference A–Z.** One entry for every keyword, statement, builtin, class and member of the prelude, in
  alphabetical order. Each entry gives the form, the rules, the errors that it can raise and an example.
- **Appendices.** Appendix A lists every compile error. Appendix B lists every runtime error. Appendix C gives the
  operator precedence and the keywords. Appendix D lists the key codes, the colors and the screen modes. Appendix E
  compares WasBas with QBasic and Visual Basic .NET. Appendix F is the glossary, which explains every term that the
  book introduces in italics. The PDF edition adds an index at the back. The online handbook has a search field
  instead.

You can find any name quickly. The search field of the handbook window looks through the chapter titles, the section
titles, the reference entries and the error messages. Chapter 2 shows you how to open the search.

## How examples work

An *example* is a short program with a title and a box around the code. Each example that prints anything has an
*Output* block below the code. The Output block shows exactly what the program prints, character for character. It is
the result you should see when you run the program yourself.

Here is how an example box is laid out. The sketch below uses placeholders. It is not a program:

```text
Example 1.1   Title of the example
    the program code, with comments that explain its intent
Output
    the text that the program prints
```

A few rules apply to all examples:

- You can type each program into the IDE as it is printed and run it. Copy the code with the Copy button of the
  example box. The Open in editor button opens the program in WasBas, ready to run.
- Some programs read answers from the keyboard. The Output block shows each answer right after the question it
  belongs to, the way it appears on the screen when you type the answer.
- Some examples draw a picture. The handbook shows a screenshot of the picture under the code.
- Some examples do not compile on purpose, to show you an error. Their box says which error the program causes, and
  the text explains how to fix it.
- Some programs use random numbers. Those programs fix the starting point of the random numbers, so that they print
  the same numbers every time you run them.
- Each example has a number. Chapter 3 is the first chapter with examples that print something, so its first example
  is "Example 3.1".

Output blocks follow one rule that surprises beginners. When a number is printed, WasBas writes a space in front of
it if the number is not negative, so `42` appears as ` 42` in an Output block. Chapter 3 explains why.

## Conventions the book uses

The book follows a few conventions. Learn them once, and the rest of the book reads smoothly.

### Code and names

Text in a monospaced font, like `Print` or `Dim`, is code. It is a keyword, a name from the reference or a piece of
a program. Keywords use the capital letters of the reference, such as `For`, `Next` and `Exit`. WasBas itself does
not care about capital letters, so `print` and `PRINT` also work. Names of your own, such as `score` or `playerName`,
are up to you.

Names that the book introduces in *italics* are terms. A term appears in italics once, where the book explains it.
Appendix F lists every term with its meaning.

### Callouts

A *callout* is a box with a short note beside the text. The book has four kinds of callout. Each kind has its own
color and title.

> [!TIP]
> A tip shows a shorter or safer way to do something. You can skip a tip on the first reading.

> [!NOTE]
> A note gives a fact that you need to know to understand the text around it.

> [!WARNING]
> A warning describes a mistake that many readers make and that is hard to find. Read warnings before you run a program.

> [!QBASIC]
> A QBasic and VB note explains how WasBas differs from QBasic and from Visual Basic .NET. If you do not know those
> languages, you can skip these notes.

### Syntax boxes

A *syntax box* shows the form of a statement. It is not a program, and it is never run. Inside a syntax box, the book
uses four kinds of notation:

- A word in *italics* is a placeholder. Replace it with your own text, number or name.
- Parts in square brackets, `[` and `]`, are optional. You can leave them out.
- Words separated by a vertical bar, inside braces, such as `{a | b}`, are a choice. Pick one of them.
- Three dots, `...`, mean that the part before them may repeat.

Everything else in a syntax box is written exactly as it is shown. Here is a syntax box that uses all four kinds of
notation. It describes no real statement:

```syntax
*keyword* [*optional part*] {*first choice* | *second choice*} *item* ...
```

Read it this way: the word *keyword* is followed by an optional part. Then you choose the first or the second choice.
Then you write an *item*, and you may write more items after it.

### References and cross-references

A name in the text that you can look up is a *cross-reference*. In the book, a cross-reference is a link. Names of
keywords, builtins and classes link to their entry in Part V. Codes such as WB2001 link to the entry in Appendix A.
Chapter titles link to the chapter. When you read the handbook in the window, a click takes you there.

## Using the handbook window

The handbook opens in its own window of the AuraGo desktop. The window has four parts:

- **The toolbar** holds the Back and Forward buttons, the search field, the Open WasBas button and the PDF button.
- **The sidebar** lists the parts and the chapters. For the chapter you are reading, it also lists the sections.
- **The content** shows the chapter, with its examples and their Output blocks.
- **The "On this page" column** lists the sections of the chapter. It appears when the window is wide enough. Under the
  chapter, Previous and Next links take you to the neighboring chapters.

Use these keys to move around:

- Ctrl+K, or the slash key, moves the cursor to the search field.
- Alt+Left goes back, and Alt+Right goes forward.
- Escape closes the sidebar when the window is narrow and the sidebar is open.

Search finds the words of the titles and the text. Titles rank first. A search for a keyword, such as `For`, lists the
chapter that teaches it and the reference entry that describes it.

The PDF button opens the whole book as one PDF file in a new browser tab. The PDF has a cover, a table of contents,
running heads, page numbers and an index. Use it to print the book or to read it on paper.

### Opening the handbook from WasBas

The WasBas IDE links to the handbook in three places:

- The Handbook button in the WasBas toolbar opens the handbook at its first chapter.
- F1 in the editor looks up the word at the cursor. If the handbook has an entry for that word, the entry opens. If
  it has no entry, the handbook searches for the word.
- Each compile error in the Problems list has a question mark button beside its code. Each runtime error in the
  console has one too. The button opens the entry for that error.

Chapter 2 describes these buttons in detail.

## Summary

- WasBas is a dialect of BASIC. It runs in the WasBas IDE, and the compiler turns each program into WebAssembly.
- The book has five parts and the appendices. Part I starts from nothing and teaches the basics step by step.
- Each example has a title, its code and, when it prints, an Output block that shows the exact result.
- Callouts, syntax boxes and cross-references follow fixed rules. Learn them once, and the book reads easily.
- The search field, the sidebar, the Handbook button and F1 help you find any name, and the PDF prints the whole book.

## Exercises

1. Name the five parts of the book, in the order in which they appear.
2. Explain what an Output block shows, and why a negative number and a positive number look different in one.
3. Find the rules for the syntax box of the text above. Which words in a syntax box are placeholders?
4. Open the handbook with the search field, and look up the word `Print`. Name the chapter that teaches it.

## Solutions

1. Part I, Getting started. Part II, The language. Part III, Graphics, sound and input. Part IV, Advanced. Part V,
   Reference A–Z. The appendices come after Part V.
2. An Output block shows the text that the program prints, exactly as it is printed. A positive number has a leading
   space in the output, and a negative number has its minus sign in that place. Chapter 3 explains this in detail.
3. A word in *italics* is a placeholder. Text in square brackets is optional. Words separated by a vertical bar in
   braces are a choice. Three dots mean that the part before them may repeat.
4. The search finds the chapter that teaches `Print` and the reference entry for `Print`. The chapter is
   Chapter 3, Your first program.
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["07-loops"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "07-loops"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 1, Welcome to WasBas" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-2: Chapter 2, The WasBas IDE

**Files:**
- Create: `documentation/wasbas-manual/en/02-ide.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 2**

File: `documentation/wasbas-manual/en/02-ide.md`
`````markdown
---
id: ide
title: The WasBas IDE
summary: A tour of the WasBas window, with its projects, editor, runner, console, problems list, examples and handbook buttons.
---

The *IDE* is the window in which you write, check, run and save WasBas programs. IDE stands for integrated
development environment, which means that the editor, the checker, the compiler and the runner all live in one
window. You do not need a separate tool for any step. This chapter shows you every part of the window and explains
how to read what it tells you. It also shows how your files are stored, so that you know where to find them later.

No WasBas program is needed to read this chapter. The examples in this chapter are about the IDE itself. Chapter 3
writes your first program.

## The window at a glance

The WasBas window is split into several areas. Each area has one job:

- **The toolbar** runs across the top of the window. It holds the buttons that run, stop and restart a program, the
  build profile, and the buttons for formatting, saving, full screen and the handbook.
- **The left column** holds two lists. The upper list, *Projects*, shows your projects. The lower list, *Examples*,
  shows the example programs that come with WasBas.
- **The center** holds the editor. Above the editor is a row of tabs, one tab for each file of the project that you
  are working on.
- **The right pane** is the *runner*. It shows the text screen of your program, and the graphics screen when the
  program draws a picture. It also takes your keyboard input while the program is running.
- **The bottom panel** has three tabs: *Console*, *Problems* and *Output*. The console shows what the program prints,
  the problems list shows the errors and warnings that the checker found, and the output tab shows the result of the
  last build.

The window looks like this. The sketch is a map of the areas, not a picture of the screen:

```text
+-----------------------------------------------------------------------+
| Run  Stop  Restart  [profile]  Format  Save  Full screen  Handbook    |
+------------------+------------------------------+---------------------+
| Projects         | main.bas  util.bas           |                     |
|                  |                              |  runner             |
| Examples         |  editor                      |  (program screen)   |
|                  |                              |                     |
+------------------+------------------------------+---------------------+
| Console   Problems   Output                                           |
+-----------------------------------------------------------------------+
```

When the window is narrow, the runner moves below the editor, so that the editor keeps its width.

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
- **Full screen** shows the runner over the whole screen. Press Escape to leave full screen.
- **Handbook** opens this handbook. Section "The handbook and F1" below describes the handbook buttons.

Beside the buttons, the toolbar shows the name of the open project and a short status. The status tells you what the
runner is doing. It shows one of these words:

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
message appears in the toolbar. When a file has changed in another place since you opened it, the IDE does not
overwrite that change. It asks you what to do. You can replace the file,
or keep both versions. When you keep both, your text goes to a new file, and the message names that file.

### Examples and read-only workspaces

The examples that come with WasBas are listed under *Examples*. Click an example to copy it into a new project of
your own. The copy opens in the editor, and you can change it and save it. Section "The examples gallery" below
explains the gallery in detail.

Some AuraGo workspaces are read-only. The IDE then shows the note "The workspace is read-only: programs run, but
changes cannot be saved." In a read-only workspace an example opens as a *preview*. A preview runs, and you can
change its text, but the Save button stays off. The label of a preview ends in "(preview, read-only)".

## Running a program

Press F5 or click Run. The IDE does three things in order. First it builds the project, which means it compiles every
`.bas` file into a program. Then it starts the program in the runner. Then the runner shows the program's screen.
The status in the toolbar changes from Building to Running while these steps happen.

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

Click Full screen to show the runner over the whole screen. Full screen is the best view for a game or a picture.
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
problems, and short notices such as "Formatted". The toolbar shows the line and the column of the cursor.

## The examples gallery

The left column lists the examples under *Examples*. Each example has a title and a short description. Click one to
open it:

- In a writable workspace, the example is copied into a new project of its own, and the copy opens in the editor.
  The copy is an ordinary project. You can change it and save it, and the original example stays unchanged.
- In a read-only workspace, the example opens as a preview. It runs, and you can change its text, but you cannot save
  it.

The examples show a range of WasBas programs, from short programs that draw a single picture to longer games and
simulations. Each example is a complete program. Read an example after you finish Part I, and run it, to see how a
larger program is built.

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
It runs at once, and you can change its text, but the preview cannot be saved. To keep your changes, copy the text
first. Then create a new project with the plus button beside *Projects*, and paste the text into its file.

## Common mistakes

Four mistakes come up again and again when readers start with the IDE:

- **Trying to save a preview.** A preview cannot be saved. The Save button stays off for a preview. Copy the text
  into a project of your own before you change it.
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
3. The message "Saved" appears in the toolbar for a few seconds. The tab of the file no longer says "(unsaved)" in its
   tooltip.
4. In a writable workspace the example is a new project of your own, and you can save it. In a read-only workspace it
   is a preview, and Save stays off.
5. The problems list shows the error WB1002, "Unterminated string literal". The question mark button opens the entry
   for WB1002 in Appendix A.
6. The status reads "Waiting for input".
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "07-loops"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "07-loops"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 2, The WasBas IDE" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-3: Chapter 3, Your first program

**Files:**
- Create: `documentation/wasbas-manual/en/03-first-program.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 3**

File: `documentation/wasbas-manual/en/03-first-program.md`
`````markdown
---
id: first-program
title: Your first program
summary: Print text and numbers, write comments, and control the text screen with Cls, Locate and Color.
---

A program is a list of instructions that the computer carries out in order, from the first line to the last. In
WasBas each instruction is a *statement*. Most statements start with a word that tells the computer what to do, such
as `Print`, which writes text to the screen. This chapter teaches your first statements. You will print text and
numbers, leave notes for yourself in the program, and place text and colors on the screen.

Chapter 2 showed you how to run a program in the IDE. Every example in this chapter is a complete program. Type it
into a new project, press F5, and compare the result with the Output block under the code. The Output block shows
exactly what the program prints.

## Printing text

The statement `Print` writes what follows it to the screen, and then it moves the cursor to the start of the next
line. The text that you want to print goes in double quotation marks. A piece of text inside quotation marks is a
*string*. A string is text, and WasBas prints it exactly as you wrote it.

```syntax
Print [*item*] [{; | ,} *item*] ...
```

The syntax box shows the form of `Print`. An *item* is text, a number or, later in the book, a value of another kind.
You may leave out all items. The words in square brackets are optional, and the three dots mean that the part before
them may repeat. Here is the simplest form, one line of text:

```basic title="Printing one line of text"
' Print writes the text, then moves to the next line
Print "Hello from WasBas"
```
```output
Hello from WasBas
```

Each `Print` statement starts a new line. When you write more than one, every text appears on its own line:

```basic title="Three lines"
Print "Line one"
Print "Line two"
Print "Line three"
```
```output
Line one
Line two
Line three
```

A `Print` with nothing after it writes an empty line. Use it to leave a gap in the output:

```basic title="A blank line"
Print "Above the gap"
Print
Print "Below the gap"
```
```output
Above the gap

Below the gap
```

> [!NOTE]
> Text in the program must be inside quotation marks, or WasBas reads it as a name. Chapter 4 explains names. Section
> "Common mistakes" below shows what happens when you forget the quotation marks.

## Printing numbers

A number needs no quotation marks. `Print` writes the digits of the number:

```basic title="Numbers and their sign"
' Print writes a space in front of a number that is not negative
Print 42
Print -42
Print 0
```
```output
 42
-42
 0
```

Look at the Output block closely. The positive numbers 42 and 0 have one space in front of their digits. The negative
number -42 has its minus sign in that place. WasBas keeps the space free for the minus sign, so the digits of every
number start in the same column. The rule applies to every number that you print, and it is the reason why the
Output blocks of this book often begin a number with a space.

The space appears only in front of a number, not behind it. A `Print` of a number ends the line right after the digits.

Numbers and text can share one `Print`. The semicolon, `;`, joins the items of one statement, and it adds no space
between them:

```basic title="Text and numbers with a semicolon"
' A semicolon joins the items of one Print with no space added
Print "Lives:"; 3
Print "Level"; 2
Print "Gold:"; 150; " coins"
```
```output
Lives: 3
Level 2
Gold: 150 coins
```

The first line shows the space in front of the 3. The text `Lives:` has no space at its end, and the number brings its
own. The third line puts a text after a number, and the text is printed exactly as it is written. If a text ends with a
space, the number adds a second space, as the warning below shows.

> [!WARNING]
> A text that ends with a space and a number that follows it give two spaces. `Print "Score: "; 42` writes
> `Score:  42`. To write one space, leave the space out of the text and let the number bring its own.

## Keeping the cursor on the line

A semicolon at the end of a `Print` statement keeps the cursor on the same line. The next `Print` continues the line:

```basic title="Staying on the same line"
' A semicolon at the end of a Print keeps the cursor on its line
Print "Loading";
Print "..."
Print "Done"
```
```output
Loading...
Done
```

The first `Print` writes `Loading` and leaves the cursor after it. The second writes `...` straight after the
word, because a text adds no space in front of itself. The third starts a new line, because it has no semicolon at its
end.

## Printing in columns

A comma between two items moves the second item to the next *print zone*. A print zone is 14 columns wide. The first
zone starts in column 1, the second in column 15, the third in column 29, and so on. Commas are the easiest way to
line up a table:

```basic title="Columns with commas"
' A comma moves to the next print zone, 14 columns wide
Print "Name", "Town"
Print "Ada", "London"
Print "Grace", "Arlington"
```
```output
Name          Town
Ada           London
Grace         Arlington
```

Each second item starts in column 15, so the words line up. The names are of different lengths, but the towns start in
the same column. A comma at the end of a `Print` moves the cursor to the next zone and keeps it on the same line.

The text screen has 80 columns. After the zone that starts in column 71, a comma starts a new line, because the next
zone would begin after the right edge of the screen.

## Quotation marks inside text

A text cannot contain a quotation mark, because the quotation mark ends the text. To put one quotation mark into a
text, write two quotation marks in a row:

```basic title="Quotation marks inside text"
' Two quotation marks in a row make one quotation mark in the text
Print "She said ""Hello"" to me"
```
```output
She said "Hello" to me
```

The question mark, `?`, is a shorter way to write `Print`. Both words do the same thing, and the question mark is
common in older programs:

```basic title="The question mark"
' ? is a shorter way to write Print
? "Short form"
? "Same result"
```
```output
Short form
Same result
```

## Comments

A *comment* is a note for the reader of the program. WasBas ignores comments completely, so they never change the
result. Use comments to explain why a part of the program is written the way it is. Comments do not repeat what the
statement already says.

WasBas has three kinds of comment:

- An apostrophe, `'`, starts a comment that runs to the end of the line.
- The word `REM` starts a comment that runs to the end of the line. It is the older form of the comment.
- A block comment starts with `/'` and ends with `'/`. A block comment may run over several lines.

```basic title="Three kinds of comment"
' An apostrophe starts a comment that runs to the end of the line
REM The word REM starts a comment as well
/' A block comment
   can run over several lines '/
Print "Only this line prints"
```
```output
Only this line prints
```

Most programs in this book use the apostrophe. Begin each program with a comment that says what the program does,
as the examples in this chapter do.

## Clearing the screen

The statement `Cls` clears the text screen. The cursor goes back to the top left corner, and the screen is empty
again. Use `Cls` to start a new screen, for example at the start of a menu or after a page of text.

```basic title="Clearing the screen"
' Cls clears the text screen; the second line is the only one left on it
Print "This line is on the screen"
Cls
Print "Only this line is on the screen now"
```
```output
This line is on the screen
Only this line is on the screen now
```

The Output block shows both lines, but the runner shows only the second one. `Cls` clears the screen that you see, and
it does not remove text from the console. The console keeps a record of every line that the program prints. This
difference is useful when you want to check what a program printed, even when it has cleared the screen since.

## Placing text with Locate

The statement `Locate` moves the cursor to a row and a column of the text screen. The next `Print` starts at that
place. Rows count from 1 at the top, and columns count from 1 at the left edge. The screen has 25 rows and 80 columns.

```basic title="Placing text with Locate"
' Row 1 is the top line of the screen, column 1 is the left edge
Cls
Locate 3, 10
Print "Row 3, column 10"
Locate 1, 1
Print "Row 1, column 1"
```
```output
Row 3, column 10
Row 1, column 1
```

The first `Print` appears in row 3, starting in column 10. The second appears at the top left corner. In the runner you
see both lines in their places. The Output block lists them in the order in which they were printed.

A `Locate` with a missing number keeps the old value of that number. `Locate , 20` moves the cursor to column 20 and
keeps its row.

## Coloring text with Color

The statement `Color` sets the color of the text and the color of its background. Each color is a number from 0 to 15.
The first number is the text color, and the second is the background color. A missing number keeps the old color. The
default text color is 7, and the default background is 0. Appendix D lists all 16 colors.

```basic title="Text colors"
' Color sets the text color and the background color, from 0 to 15
Color 14, 1
Print "Text in color 14 on color 1"
Color 7, 0
Print "Back to the normal colors"
```
```output
Text in color 14 on color 1
Back to the normal colors
```

The colors change only the screen. The text itself stays the same, so the Output block shows the words without any color.

## Common mistakes

WasBas checks the program before it runs it. When it finds an error, it reports the error with a code, and the program
does not run. The following examples show the most common mistakes of this chapter.

### Text without quotation marks

Without quotation marks, WasBas reads the word after `Print` as a name. A name must be declared before it is used, so
WasBas stops with an error:

```basic error=WB2001 title="Text without quotation marks"
' Without quotation marks, Hello is read as a name that does not exist
Print Hello
```

The fix is to put the text in quotation marks: `Print "Hello"`. Chapter 4 explains names. The entry for [[WB2001]]
explains this error in detail.

### A text that is not closed

A text that starts with a quotation mark must end with one. When the line ends first, WasBas stops with the error
WB1002:

```basic error=WB1002 title="A missing closing quotation mark"
Print "Hello
```

The fix is to add the closing quotation mark at the end of the text. The error is listed under [[WB1002]].

### A row or a color that does not exist

The text screen has 25 rows, and the colors run from 0 to 15. A statement that asks for a row or a color outside these
ranges stops the program with runtime error 5, "Illegal function call". The program stops at that line, so the
`Print` after it never runs:

```basic runtime-error=5 title="A row that is off the screen"
' The text screen has 25 rows, so row 26 does not exist
Cls
Locate 26, 1
Print "This line is never printed"
```

The color in the next example is outside its range too:

```basic runtime-error=5 title="A color that does not exist"
' Colors run from 0 to 15, so 16 is not a color
Color 16
Print "This line is never printed"
```

Both programs stop with the message "Illegal function call". Appendix B lists every runtime error.

> [!TIP]
> When a program prints text that runs past the right edge of the screen, the text continues on the next row. When the
> text reaches the bottom row, the whole screen moves up one row to make room. The Output block shows the text as one
> long line, because it keeps the text as the program printed it, and not as the screen splits it.

## Summary

- `Print` writes text and numbers, and then it moves the cursor to the next line. A `Print` with nothing after it
  writes an empty line.
- A text goes in double quotation marks. Two quotation marks in a row make one quotation mark inside a text.
- A number that is not negative has a space in front of its digits. The space is the place where a minus sign goes.
- A semicolon joins items without adding a space. A comma moves to the next print zone, which is 14 columns wide.
  A semicolon at the end of a `Print` keeps the cursor on its line.
- A comment starts with an apostrophe, with `REM`, or with `/'` and ends with `'/`. WasBas ignores comments.
- `Cls` clears the screen. `Locate` moves the cursor to a row and a column. `Color` sets the text and background
  colors, from 0 to 15.

## Exercises

1. Print your first name on one line, and the name of your home town on the next line.
2. Print a price list of three items in two columns. Use a comma to start the second column.
3. Print the words `Score:` and a number, so that the output reads `Score: 1200`. Use a semicolon.
4. Print three words, each in a different color. Use `Color` before each `Print`, and set the background to 0.
5. Use `Locate` to write `WasBas` in row 2, column 30. Then write `Done` on the line below it.
6. The following program does not compile. Find the error and correct it:
   `Print "Total: 5`.

## Solutions

### Exercise 1

```basic title="Solution 1: a name and a town"
' A first name and a home town, one line each
Print "Ada"
Print "London"
```
```output
Ada
London
```

### Exercise 2

```basic title="Solution 2: a price list"
' Items in the first column, prices in the second
Print "Item", "Price"
Print "Bread", "2"
Print "Milk", "1"
Print "Cheese", "5"
```
```output
Item          Price
Bread         2
Milk          1
Cheese        5
```

### Exercise 3

```basic title="Solution 3: a score"
' A text, a semicolon and a number: the text needs no space at its end
Print "Score:"; 1200
```
```output
Score: 1200
```

### Exercise 4

```basic title="Solution 4: three colors"
' Each word has its own color; the background stays color 0
Color 10, 0
Print "First"
Color 12, 0
Print "Second"
Color 9, 0
Print "Third"
Color 7, 0
```
```output
First
Second
Third
```

### Exercise 5

```basic title="Solution 5: placing a word"
' Row 2, column 30 holds the word; the Print after it starts the next line
Cls
Locate 2, 30
Print "WasBas"
Print "Done"
```
```output
WasBas
Done
```

### Exercise 6

The text is not closed, so WasBas reports WB1002. The fix adds the closing quotation mark, and the text becomes
`Total: 5`:

```basic title="Solution 6: a closed text"
' The closing quotation mark ends the text
Print "Total: 5"
```
```output
Total: 5
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "07-loops"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "07-loops"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 3, Your first program" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-4: Chapter 4, Variables and values

**Files:**
- Create: `documentation/wasbas-manual/en/04-variables.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 4**

File: `documentation/wasbas-manual/en/04-variables.md`
`````markdown
---
id: variables
title: Variables and values
summary: Name values with Dim and Const, use the basic types and arithmetic, and learn the order in which operators work.
---

A program works with values: numbers, text and the answers of yes-or-no questions. A value needs a place where the
program can keep it and find it again. That place is a *variable*. A variable has a name, a type and a current value.
The name tells you what the variable is for, the type tells WasBas what kind of value it may hold, and the value
changes as the program runs. This chapter teaches you to declare variables, to choose their types, to calculate with
them and to store fixed values with constants.

## Declaring a variable

You create a variable with the statement `Dim`, which is short for *dimension*. The statement names the variable and
gives it a type. Here is the form of the statement:

```syntax
Dim *name* As *type* [= *value*]
Dim *name* = *value*
```

The first form names the type yourself. The part `= *value*` is optional, and it gives the variable a starting
value. The second form leaves the type to WasBas. WasBas takes the type from the value, as a later section shows.

A variable must be declared before the program uses it. Once a variable exists, you give it a new value with an
assignment, which is a statement with an equals sign. The left side names the variable, and the right side is the
new value:

```basic title="A variable that changes"
' A variable keeps one value until the program gives it a new one
Dim score As Integer
score = 10
Print score
score = 25
Print score
```
```output
 10
 25
```

The statement `Dim score As Integer` creates the variable and gives it the type `Integer`. The line `score = 10`
stores the number 10 in it. The next `Print` shows the value 10. After `score = 25`, the same variable holds 25, and
the second `Print` shows that new value. The name `score` stays the same, and only its value changes.

Read the statement `score = 10` as "score becomes 10", and not as a statement that something is equal. In WasBas the
equals sign of an assignment means that the variable takes the new value. Chapter 6 shows the equals sign in
comparisons, where it asks a question.

### Names

A name is your choice, as long as it follows three rules. A name starts with a letter. It contains letters, digits and
underscores, and no spaces or other symbols. It is not a keyword of WasBas, such as `Print` or `Dim`. Choose names
that say what a variable holds, such as `score`, `playerName` or `lives`. A name such as `x` is short, and it works,
but a program that uses many variables reads better with longer names.

WasBas does not distinguish between capital and small letters in names. The next example shows this rule:

```basic title="Capital letters in names"
' Score and SCORE name the same variable
Dim score As Integer
SCORE = 7
Print score
```
```output
 7
```

WasBas shows a name in the spelling of the `Dim` statement, so a name that you declare as `score` appears as `score`
in error messages, even when you write it in capital letters somewhere else.

### Every variable is declared

WasBas requires you to declare every variable. This rule is called `Option Explicit`, and it is on by default. A
name that is used without a `Dim` statement is an error, and the program does not run. The rule protects you from
typing mistakes. Without it, a misspelled name would quietly create a new variable with a value of 0.

```basic error=WB2001 title="A misspelled variable name"
Dim total As Integer
totl = 5
```

The error WB2001 says that the name `totl` is not declared. The fix is to write the name as it was declared, `total`.
The entry for [[WB2001]] explains this error in detail. Chapter 11 explains `Option` statements.

## The basic types

A *type* tells WasBas what kind of value a variable may hold, and how much memory the variable needs. Types also tell
WasBas which operations make sense. You cannot multiply a text by a number, for example. The six basic types of this
chapter are these:

| Type | What it holds | Example declaration |
|---|---|---|
| `Integer` | whole numbers from -2147483648 to 2147483647 | `Dim count As Integer = 42` |
| `Long` | larger whole numbers, up to about 9.2 quintillion | `Dim population As Long = 3000000000` |
| `Single` | decimal numbers with about 7 digits of precision | `Dim ratio As Single = 0.5` |
| `Double` | decimal numbers with about 15 digits of precision | `Dim price As Double = 2.5` |
| `String` | text, in quotation marks | `Dim title As String = "Report"` |
| `Boolean` | the answer of a yes-or-no question, `True` or `False` | `Dim ready As Boolean = True` |

`Integer` is the type to use for whole numbers such as the lives of a player or the number of items in a list. Use
`Long` when an `Integer` is too small, for example for a count of bytes or for a large score. Use `Double` for
decimal numbers such as prices or measurements. Use `Single` only when the program must save memory and the lower
precision is acceptable. Chapter 12 describes every numeric type, and Appendix C lists the keywords.

The numbers that you write in a program have types too. A number without a decimal point and without a suffix is an
`Integer` when it fits in an `Integer`. A bigger whole number is a `Long`. A number with a decimal point is a `Double`.
A text in quotation marks is a `String`, and `True` and `False` are `Boolean` values.

### Default values

Every new variable starts with a *default value*. The default depends on the type. An `Integer`, a `Long`, a `Single`
and a `Double` start at 0. A `String` starts as the empty text, which has no characters at all. A `Boolean` starts as
`False`. The next example shows the default values of three variables:

```basic title="Starting values"
' Every new variable starts with a default value
Dim count As Integer
Dim label As String
Dim done As Boolean
Print count
Print "[" & label & "]"
Print done
```
```output
 0
[]
False
```

The square brackets around `label` in the second line are not part of the program's syntax. They are text that the
program writes around the empty string, so that you can see where the empty text is. The `&` operator, which joins
text, appears in a later section of this chapter.

Notice that the `Integer` prints as ` 0`, with a space in front, and the `Boolean` prints as `False`, without one.
Chapter 3 explained the space in front of a number.

### Values give the type

When you write `Dim` with a value, and without a type, WasBas takes the type from the value. The rule is simple: a
whole number that fits in an `Integer` gives an `Integer`, a bigger whole number gives a `Long`, a number with a
decimal point gives a `Double`, a text gives a `String`, and `True` or `False` gives a `Boolean`:

```basic title="Types from the value"
' Dim with a value takes the type of the value
Dim items = 5
Dim big = 3000000000
Dim price = 2.5
Dim title = "Report"
Dim ready = True
Print items
Print big
Print price
Print title
Print ready
```
```output
 5
 3000000000
 2.5
Report
True
```

The number 3000000000 is larger than an `Integer` can hold, so WasBas makes `big` a `Long`. Each of the five variables
takes its type from its value, and nothing else tells WasBas which type to use.

A `Dim` statement without a type and without a value is an error, because WasBas cannot know the type of the variable:

```basic error=WB2009 title="A variable without a type"
Dim score
```

The entry for [[WB2009]] shows the fix: add `As` and a type, or give the variable a value.

### Several names in one Dim

One `Dim` statement can declare several variables. A type that comes after the last name applies to all names of the
statement. Here both names are `Integer`, because the type follows both of them:

```basic title="Several names in one Dim"
' Both names are Integer, because the type comes after both of them
Dim width, height As Integer
width = 4
height = 9
Print width
Print height
```
```output
 4
 9
```

> [!NOTE]
> The type after a list of names applies to every name in that list. Write `Dim width, height As Integer` when both
> variables are `Integer`. Write `Dim width As Integer, height As Double` when they need different types, with its own
> `As` for each name.

## Arithmetic

WasBas calculates with the *arithmetic operators*, which are the symbols that you already know from mathematics. An
*operator* is a symbol that combines values. The arithmetic operators are these:

- `+` adds two numbers.
- `-` subtracts the second number from the first. A minus sign in front of a single number makes it negative.
- `*` multiplies two numbers.
- `/` divides the first number by the second. Its result is always a decimal number.
- `\` divides and drops the fraction. Its result is a whole number. Chapter 13 covers it in detail.
- `Mod` gives the remainder of a division.
- `^` raises the first number to the power of the second.

The next program uses each operator on the same two variables, so that you can compare the results:

```basic title="The arithmetic operators"
' Each operator works on the same two whole numbers
Dim a As Integer = 7
Dim b As Integer = 2
Print a + b
Print a - b
Print a * b
Print a / b
Print a \ b
Print a Mod b
Print a ^ b
```
```output
 9
 5
 14
 3.5
 3
 1
 49
```

The division `a / b` gives 3.5, because `/` keeps the fraction. The integer division `a \ b` gives 3, because `\` drops
the fraction. The remainder `a Mod b` is 1, because 7 is one more than the 6 that three times 2 makes. The power `a ^ b`
is 49, which is 7 times 7. Its result is a `Double`, but a whole result prints without a decimal point.

The division `/` always gives a decimal number, even when the result is whole. `8 / 2` is the `Double` 4, and it
prints as ` 4`. Use `\` when you want a whole number as the answer.

The next program shows the difference between `/`, `\` and `Mod` with negative numbers:

```basic title="Division that drops the fraction"
' / keeps the fraction; \ drops it and rounds toward zero
Print 7 / 2
Print 7 \ 2
Print -7 \ 2
Print 17 Mod 5
Print -7 Mod 3
```
```output
 3.5
 3
-3
 2
-1
```

The integer division of -7 by 2 gives -3, not -4, because `\` drops the fraction of -3.5 by moving toward zero. The
remainder takes the sign of the first number, so `-7 Mod 3` is -1, and `17 Mod 5` is 2.

### Constants

Sometimes a value must not change. The number of pages of a book is one such value, and the tax rate of a shop is
another. For fixed values, use a *constant*. A constant is declared with `Const`, and its value cannot be changed
after the declaration. Here is the form of the statement:

```syntax
Const *name* [As *type*] = *value*
```

The `Const` statement gives a name to a value, and the name tells the reader what the value means. Here are two
constants, one with an explicit type, and one that WasBas types for you:

```basic title="Constants"
' A constant has a fixed value that cannot change
Const Pages = 12
Const Ratio As Double = 0.5
Print Pages
Print Ratio
```
```output
 12
 0.5
```

A constant can be calculated from other constants. The value is worked out when the program is compiled:

```basic title="Constants from expressions"
' A constant can be worked out from another constant
Const Pages = 12
Const Total = Pages * 2
Print Total
```
```output
 24
```

Trying to change a constant is an error. The next program tries to assign a new value to `Limit`:

```basic error=WB2003 title="Changing a constant"
Const Limit = 10
Limit = 20
```

The error WB2003 says that the name `Limit` cannot be assigned. Use a `Dim` variable when the value must change.

## Operator precedence

An expression with several operators has to be worked out in a fixed order. The order is called the *precedence* of
the operators. Operators with a higher precedence are worked out first. Multiplication, for example, comes before
addition, so `2 + 3 * 4` is 14, and not 20. The table lists the operators of this chapter, from the highest
precedence to the lowest:

| Operator | What it does |
|---|---|
| `^` | raises to a power |
| `-` in front of a number | makes a number negative |
| `*` and `/` | multiply and divide |
| `\` | integer division |
| `Mod` | remainder |
| `+` and `-` | add and subtract |
| `&` | joins text |

Operators of the same precedence are worked out from left to right. The table is short on purpose. Chapter 13 gives the
complete table with the comparisons and the logical operators, and Appendix C repeats it.

The parentheses `(` and `)` change the order. Whatever stands inside them is worked out first, as in mathematics. The
next program shows the rules at work:

```basic title="Which operation comes first"
' Multiplication comes before addition, and ^ comes before the minus sign
Print 2 + 3 * 4
Print (2 + 3) * 4
Print -2 ^ 2
Print 10 - 4 - 3
```
```output
 14
 20
-4
 3
```

The first line gives 14, because `3 * 4` is worked out before `2 + 3`. The second line uses parentheses, so `2 + 3` comes
first, and the result is 20. The third line is -4, not 4. The power `2 ^ 2` is worked out before the minus sign, so the
line means minus the square of 2. Write `(-2) ^ 2` when you want the square of -2. The last line gives 3, because
the two minus signs are worked out from left to right: `10 - 4` is 6, and `6 - 3` is 3.

> [!QBASIC]
> In QBasic the power `^` also comes before a minus sign in front of a number, so `-2 ^ 2` is -4 there too. Visual Basic
> .NET follows the same rule. Appendix E lists the other differences in the arithmetic of the three languages.

## Joining text

The operator `&` joins two texts into one text. It also converts a number into text before it joins, so you can
combine text and numbers in one line. `&` has a lower precedence than `+`, which matters when a line contains both:

```basic title="Joining text with &"
' & joins text and numbers, and + adds numbers before it joins anything
Dim points As Integer = 12
Print "Points: " & points
Print "Next: " & points + 1
```
```output
Points: 12
Next: 13
```

The second line works as you would expect, because `points + 1` is worked out first. The result, 13, is then joined to
the text. The `+` operator adds numbers, and it does not join text to numbers. Chapter 17 describes the operations on
text in detail.

> [!WARNING]
> The `+` operator joins two texts, but it does not join a text and a number. Use `&` to combine text with a number.
> The next example shows the error that WasBas reports for `+` with text and a number:

```basic error=WB2102 title="Plus with text and a number"
Print "Score: " + 10
```

The error WB2102 says that the operator `+` is not defined for `String` and `Integer`. The fix is to write `&` in its
place: `Print "Score: " & 10`. The entry for [[WB2102]] explains the error in detail.

## Limits of the types

An `Integer` holds numbers from -2147483648 to 2147483647. A result that is larger than that range does not stop the
program. It wraps around, and the number continues from the smallest value:

```basic title="Integers wrap around"
' The largest Integer plus 1 wraps around to the smallest
Dim big As Integer = 2147483647
Print big + 1
```
```output
-2147483648
```

Wrapping is silent. The program does not warn you, and the result is wrong for most purposes. Choose `Long` for
values that may grow, and check the range of a value before you multiply two large numbers. Chapter 12 explains how
to make an overflow stop the program instead.

Decimal numbers have a limit too. A `Double` keeps about 15 digits, and a `Single` keeps about 7. Most decimal numbers
cannot be stored exactly in binary, so a small rounding error can appear. The next program shows this:

```basic title="Single and Double precision"
' A Single keeps about 7 digits, a Double about 15
Dim one As Single = 1
Dim three As Single = 3
Dim sum As Double = 0.1 + 0.2
Print one / three
Print sum
```
```output
 0.33333334
 0.30000000000000004
```

The sum of 0.1 and 0.2 is not exactly 0.3, because neither number has an exact binary form. The `Single` shows the
rounding after seven digits, and the `Double` shows it after sixteen. Do not compare decimal numbers with `=` when you
need an exact result. Compare them with a small difference, or round them first.

### Decimal numbers in whole-number variables

Storing a decimal number in an `Integer` loses the fraction. WasBas rounds the number to the nearest whole number. When
the fraction is exactly one half, WasBas rounds to the even whole number, so 2.5 becomes 2 and 3.5 becomes 4:

```basic title="A decimal number in a whole-number variable"
' 2.5 is rounded to the nearest even whole number when it is stored
Dim n As Integer
n = 2.5
Print n
```
```output
 2
```

The program compiles with the warning WB3101, which says that the conversion rounds. A warning does not stop the
program, but it tells you that the rounding may not be the one you wanted. Use `CInt` to convert on purpose, as
chapter 5 shows.

## Common mistakes

The mistakes in this chapter are the ones that WasBas reports most often. Each example below does not compile, and
the code in the error box names the error.

### A variable without a type

A `Dim` statement needs either a type or a value. The next program gives neither:

```basic error=WB2009 title="A Dim without a type"
Dim total
total = 0
```

The entry for [[WB2009]] shows the fix: `Dim total As Integer`.

### Text stored in a number

A variable of type `Integer` holds only whole numbers. Assigning a text to it is an error:

```basic error=WB2104 title="Text stored in a number"
Dim age As Integer
age = "forty"
```

The error WB2104 says that the type `String` cannot be assigned to `Integer`. The fix is to store a number, such as
`age = 40`. Chapter 5 shows how to read a number from text that the user types.

## Summary

- `Dim` declares a variable with a name and a type, and the value of the variable can change. A `Dim` with a value and
  no type takes its type from the value.
- The basic types are `Integer`, `Long`, `Single`, `Double`, `String` and `Boolean`. A new variable starts with a
  default value: 0 for the numbers, the empty text for `String`, and `False` for `Boolean`.
- `Option Explicit` is on by default, so every variable must be declared. An undeclared name is an error.
- The arithmetic operators are `+`, `-`, `*`, `/`, `\`, `Mod` and `^`. The operator `/` always gives a decimal result.
- `Const` declares a value that cannot change. A constant may be calculated from other constants.
- Operators have a precedence. `^` comes first, then the minus sign in front of a number, then `*` and `/`, then `\`,
  then `Mod`, then `+` and `-`, and finally `&`. Parentheses change the order.
- `&` joins text, and it converts numbers into text. `+` adds numbers, and it does not join a text and a number.

## Exercises

1. Declare an `Integer` variable for your age, give it a value, and print it. Then change the value and print it again.
2. Declare two `Integer` variables, `length` and `width`, and print their area. Use `*`.
3. Declare a `Const` for a price of 12, and print the total of three items with `&`, so that the output reads
   `Total: 36`.
4. Print the number of whole groups of 4 in 23, and the number left over. Use `\` and `Mod`. Both answers must be in
   one line of text each, such as `Groups: 5`.
5. Declare a `Double` variable with the value 100, then print half of it. Print a line that reads `Half: 50`.
6. The following program does not compile. Find the error, and correct it:
   `Dim total As Integer` followed by `totl = 5`.

## Solutions

### Exercise 1

```basic title="Solution 1: an age that changes"
' An age is a whole number, so it is an Integer
Dim age As Integer = 36
Print age
age = 37
Print age
```
```output
 36
 37
```

### Exercise 2

```basic title="Solution 2: the area of a rectangle"
' The area is the length times the width
Dim length As Integer = 7
Dim width As Integer = 3
Print "Area: " & length * width
```
```output
Area: 21
```

### Exercise 3

```basic title="Solution 3: the total of three items"
' Three items at the price of 12 each
Const Price = 12
Print "Total: " & Price * 3
```
```output
Total: 36
```

### Exercise 4

```basic title="Solution 4: groups and the rest"
' Whole groups of 4 with \, and the remainder with Mod
Print "Groups: " & 23 \ 4
Print "Left over: " & 23 Mod 4
```
```output
Groups: 5
Left over: 3
```

### Exercise 5

```basic title="Solution 5: half of a value"
' Half of 100 is 50, and the Double division keeps the fraction
Dim value As Double = 100
Print "Half: " & value / 2
```
```output
Half: 50
```

### Exercise 6

The name `totl` is not declared, because the declaration says `total`. WasBas reports WB2001. The fix writes the name
as it was declared:

```basic title="Solution 6: the name as declared"
' The name must match the declaration exactly, apart from capital letters
Dim total As Integer
total = 5
Print total
```
```output
 5
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "07-loops"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "07-loops"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 4, Variables and values" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-5: Chapter 5, Asking the user

**Files:**
- Create: `documentation/wasbas-manual/en/05-input.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 5**

File: `documentation/wasbas-manual/en/05-input.md`
`````markdown
---
id: input
title: Asking the user
summary: Read text and numbers from the user with Input and LineInput, and convert text to numbers with Val and CInt.
---

Until now, every program has printed its own information. A useful program also asks the user for information. A
calculator needs the numbers to add, a greeting needs a name, and a game needs the player's choice. WasBas asks the
user with the statements `Input` and `LineInput`. Each of them waits until the user types a line of text and presses
Enter, and then it stores what was typed in a variable.

This chapter explains both statements and shows how the answer is stored. It also explains how to turn the text of an
answer into a number, which the program can calculate with. The answers of the examples are typed for you, as the
handbook runs them. Each answer appears in the Output block right after its question, the same way it appears on the
screen when you type it yourself.

## Asking with Input

The statement `Input` shows a question, waits for the answer and stores the answer in a variable. Here is its form:

```syntax
Input [*prompt* {; | ,}] *variable* [, *variable*] ...
```

The *prompt* is the question. It is a text in quotation marks, and it is optional. The character after the prompt
decides how the question looks. A semicolon adds a question mark and a space after the prompt. A comma prints the
prompt exactly as it is written. A program without a prompt shows only a question mark and a space. The *variable* is
the name of a variable that the answer goes into. You may name several variables, separated by commas. Section
"Several answers on one line" explains that case.

The first example asks for a name and greets the user with it:

```basic title="Asking for a name" stdin="Ada"
' Input shows the prompt, then waits for the answer
Dim person As String
Input "Name"; person
Print "Hello, " & person & "."
```
```output
Name? Ada
Hello, Ada.
```

The statement `Input "Name"; person` prints `Name`, adds the question mark and the space, and waits. The user types
`Ada` and presses Enter. The answer goes into `person`, and the next line uses it. The `Print` line joins the text
with the answer by means of `&`, which was explained in Chapter 4.

The variable `person` is a `String`, because a name is text. Declare a variable with the type that matches the
answer. Numbers need an `Integer`, a `Long` or a `Double`, and text needs a `String`.

### How the question looks

The character after the prompt decides how the question looks. Compare the next two programs. The first uses a
comma, and the second uses a semicolon:

```basic title="A prompt that ends with a comma" stdin="36"
' With a comma after the prompt, Input prints the prompt and no question mark
Dim age As Integer
Input "How old are you: ", age
Print "Next year you will be " & (age + 1)
```
```output
How old are you: 36
Next year you will be 37
```

The prompt `How old are you: ` is printed exactly as it is written, with its colon and its space. The answer `36`
follows directly after it on the same line. The `Print` uses parentheses around `age + 1`, so the addition is done
first, as Chapter 4 explained. Without the parentheses, `&` would join the text to `age` first, and `+ 1` would fail.

Without a prompt, `Input` shows a question mark and a space, and nothing else. The next program has no prompt:

```basic title="Input without a prompt" stdin="2.5"
' Without a prompt, Input shows a question mark and waits
Dim weight As Double
Input weight
Print "Double the weight is " & weight * 2
```
```output
? 2.5
Double the weight is 5
```

The variable `weight` is a `Double`, so the answer 2.5 is stored as a decimal number. Multiplying it by 2 gives 5, and
the `Print` writes it without a decimal point, because the number is whole.

> [!NOTE]
> A question mark or a prompt is printed on the screen, and the answer you type is printed after it. The Output block
> shows both, on one line, because the answer appears where the cursor waits. The text of the answer is not printed a
> second time by the program.

## Several answers on one line

A single `Input` statement can ask for several answers at once. Separate the variables with commas. The user then
types the answers on one line, separated by commas as well:

```basic title="Two numbers on one line" stdin="3, 4"
' One line can hold several answers, separated by commas
Dim width As Integer
Dim height As Integer
Input "Width and height"; width, height
Print "Area: " & width * height
```
```output
Width and height? 3, 4
Area: 12
```

The first answer, 3, goes into `width`, and the second answer, 4, goes into `height`. The `Print` multiplies the two
numbers and joins the result to the text, as the `&` operator does.

A text answer may contain commas too. Put the whole text in quotation marks, and the comma inside the quotation marks
belongs to the text. The next program asks for a name and an age on one line:

```basic title="Quoted text keeps its commas" stdin="\"Smith, John\", 36"
' Quotation marks keep the comma inside the name
Dim name As String
Dim age As Integer
Input "Name and age"; name, age
Print name & " is " & age
```
```output
Name and age? "Smith, John", 36
Smith, John is 36
```

The first field is the text `Smith, John`, which contains a comma. The quotation marks around it are not part of the
name. The second field is the number 36.

When the user types fewer answers than the program asks for, the missing answers are left empty. A missing number
becomes 0, and a missing text becomes the empty text. The next example shows what happens to the second number:

```basic title="A missing field counts as zero" stdin="7"
' The second number is missing from the line, so height becomes 0
Dim width As Integer
Dim height As Integer
Input "Width and height"; width, height
Print "Area: " & width * height
```
```output
Width and height? 7
Area: 0
```

The program does not ask again. It takes the answers that it has, and the missing number becomes 0. Chapter 22 explains
how to check the answers that the user types.

## Reading a whole line with LineInput

The statement `LineInput` reads the whole line that the user types, and it stores that line in a `String` variable.
It does not split the line at commas. Use `LineInput` for text answers that may contain commas, such as an address,
a sentence or a title. Its form is this:

```syntax
LineInput [*prompt* {; | ,}] *variable*
```

The prompt works as it does in `Input`, with one difference. `LineInput` prints the prompt exactly as it is written,
and it never adds a question mark. The next program reads a whole line:

```basic title="Reading a whole line" stdin="Ada Lovelace, 1815"
' LineInput keeps the whole line, commas and all
Dim answer As String
LineInput "Tell me about yourself: "; answer
Print "You wrote: [" & answer & "]"
```
```output
Tell me about yourself: Ada Lovelace, 1815
You wrote: [Ada Lovelace, 1815]
```

The prompt appears exactly as written, and the answer follows it. The whole line, including the comma and the year,
goes into `answer`. The square brackets in the second line show where the text begins and ends, so that you can see
any spaces at its ends.

> [!WARNING]
> The target of `LineInput` must be a `String`. A number cannot hold a line of text. Use `Input` when the answer is a
> number, and `LineInput` when the answer is text. The entry for [[WB2104]] shows the error that a number target
> causes. The example in section "Common mistakes" below shows it too.

The word `LineInput` has a second spelling. Two words, `Line Input`, mean the same statement, and the handbook writes
the one-word form in its examples. Chapter 3 described the rule for capital letters: WasBas does not care about them.

## Converting text to numbers

Often the user types a number, but the program receives the answer as text. A line that is read with `LineInput` is
always text, even when it looks like a number. To calculate with it, convert the text into a number. Two functions
do most of this work: `Val` and `CInt`.

The function `Val` reads a number from the start of a text. It reads as far as the number goes, and it stops at the
first character that does not belong to a number. A text that does not begin with a number gives the number 0. The
next program reads a text with `LineInput`, converts it with `Val`, and calculates with the result:

```basic title="Converting text with Val" stdin="12 apples"
' Val turns the text into a number; the text after the number is ignored
Dim reply As String
Dim count As Integer
LineInput "How many: "; reply
count = CInt(Val(reply))
Print "Twice that is " & count * 2
```
```output
How many: 12 apples
Twice that is 24
```

The text `12 apples` starts with the number 12, so `Val` gives 12. The words after the number are ignored. The
function `CInt` converts the decimal result of `Val` into an `Integer`. Multiplying it by 2 gives 24.

Val reads only as far as a number can go. The next program shows two cases:

```basic title="Val reads as far as it can"
' Val stops at the first character that cannot be part of a number
Print Val("12abc")
Print Val("3.5 kg")
```
```output
 12
 3.5
```

In the first case the letters `abc` end the number, and `Val` returns 12. In the second case the space after `3.5`
ends the number, and `Val` returns 3.5. `Val` accepts a decimal point and a sign, such as `-3.5`.

### Rounding with CInt

The function `CInt` converts a number into an `Integer`. A decimal number is rounded to the nearest whole number.
When the fraction is exactly one half, the result is the even whole number. The rule is the same as the rule that
applies when you store a decimal number in an `Integer`, which Chapter 4 showed:

```basic title="Rounding with CInt"
' CInt rounds to the nearest whole number; a half goes to the even number
Print CInt(2.5); CInt(3.5)
```
```output
 2 4
```

The number 2.5 is exactly between 2 and 3. The even number is 2, so `CInt(2.5)` is 2. The number 3.5 is between 3 and 4,
and the even number is 4. Use `CInt` whenever you want the conversion to be visible in your program, and not hidden
in an assignment.

### A complete conversion

The next program asks for a temperature in degrees Celsius, and it prints the same temperature in degrees Fahrenheit.
It asks with `Input`, because the answer is a number, and it calculates with the number that it receives:

```basic title="Temperature in Fahrenheit" stdin="100"
' Convert a temperature from Celsius to Fahrenheit
Dim celsius As Integer
Input "Celsius"; celsius
Print "Fahrenheit: " & (celsius * 9 / 5 + 32)
```
```output
Celsius? 100
Fahrenheit: 212
```

The formula multiplies the Celsius value by 9, divides it by 5 and adds 32. The division `/` gives a decimal number, as
Chapter 4 explained, so the result is a `Double`. The result is a whole number here, so it prints without a decimal
point.

## Common mistakes

Input in WasBas is strict about the types of its variables, and it is forgiving about the text the user types. The
following mistakes are the ones that readers meet most often.

### Text that is not a number

When the user types text that does not start with a number, and the variable is a number, `Input` does not report an
error. It stores 0 and continues. The next program shows the result:

```basic title="Text that is not a number" stdin="forty"
' The text is not a number, so Input stores 0 and does not ask again
Dim age As Integer
Input "Age"; age
Print "Age is " & age
```
```output
Age? forty
Age is 0
```

The program has no way to tell that the answer was wrong. Read a text with `LineInput`, check it, and convert it with
`Val` when you need to report the mistake to the user. Chapter 22 shows how to handle such answers.

### LineInput into a number

`LineInput` stores text, so its target must be a `String`. A number as the target is an error:

```basic error=WB2104 title="LineInput into a number"
Dim age As Integer
LineInput age
```

The error WB2104 says that the text cannot be assigned to an `Integer`. The fix is either to read the answer with
`Input`, or to read it with `LineInput` into a `String` and convert it with `Val`.

## Summary

- `Input` asks a question and stores the answer in one or more variables. The character after the prompt decides how
  the question looks: a semicolon adds a question mark, a comma prints the prompt as it is, and no prompt gives a
  question mark alone.
- Several answers can be typed on one line, separated by commas. A text in quotation marks keeps its commas. A missing
  answer becomes 0 or the empty text.
- `LineInput` reads a whole line into a `String`, with the prompt printed exactly as written.
- `Val` reads a number from the start of a text, and it returns 0 when the text does not begin with a number.
- `CInt` converts a number into an `Integer`, and it rounds a half to the even whole number.
- A number target that receives text from `Input` gets 0. A `String` target for a number gives the error WB2104 in
  `LineInput`.

## Exercises

1. Ask the user for a name with `Input`, and print the greeting `Welcome, ` followed by the name. Use `&`.
2. Ask for two numbers on one line, separated by a comma, and print their sum. Use `Input` with two variables.
3. Ask for a place with `LineInput`. The answer may contain a comma, such as `Paris, France`. Print the place with
   the text `Your place: ` in front of it.
4. Ask for a price and a quantity on one line, with the prompt `Price and quantity` followed by a semicolon. Store
   the price in a `Double` and the quantity in an `Integer`. Print the total of the two.
5. Ask for a weight with `LineInput`, such as `9 kg`. Convert the text with `Val`, and print half of the weight.
6. Ask for a number of apples with `Input`. Print the number of pairs, and the number of apples left over, using `\`
   and `Mod`.

## Solutions

### Exercise 1

```basic title="Solution 1: a welcome" stdin="Grace"
' Greet the user by the name that was typed
Dim name As String
Input "Name"; name
Print "Welcome, " & name
```
```output
Name? Grace
Welcome, Grace
```

### Exercise 2

```basic title="Solution 2: the sum of two numbers" stdin="19, 23"
' Two numbers on one line give the sum
Dim first As Integer
Dim second As Integer
Input "Two numbers"; first, second
Print "Sum: " & first + second
```
```output
Two numbers? 19, 23
Sum: 42
```

### Exercise 3

```basic title="Solution 3: a place with a comma" stdin="Paris, France"
' LineInput keeps the comma, because it reads the whole line
Dim place As String
LineInput "Place: "; place
Print "Your place: " & place
```
```output
Place: Paris, France
Your place: Paris, France
```

### Exercise 4

```basic title="Solution 4: a price and a quantity" stdin="2.5, 4"
' Two answers on one line; the prompt ends with a semicolon and gets a question mark
Dim price As Double
Dim quantity As Integer
Input "Price and quantity"; price, quantity
Print "Total: " & price * quantity
```
```output
Price and quantity? 2.5, 4
Total: 10
```

### Exercise 5

```basic title="Solution 5: half of a weight" stdin="9 kg"
' Val reads the 9 from the text, and the division gives half of it
Dim reply As String
LineInput "Weight: "; reply
Print "Half: " & Val(reply) / 2
```
```output
Weight: 9 kg
Half: 4.5
```

### Exercise 6

```basic title="Solution 6: pairs and apples" stdin="13"
' \ counts the whole pairs, and Mod gives the apple that is left over
Dim apples As Integer
Input "Apples"; apples
Print "Pairs: " & apples \ 2
Print "Left over: " & apples Mod 2
```
```output
Apples? 13
Pairs: 6
Left over: 1
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "07-loops"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "07-loops"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 5, Asking the user" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-6: Chapter 6, Making decisions

**Files:**
- Create: `documentation/wasbas-manual/en/06-decisions.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 6**

File: `documentation/wasbas-manual/en/06-decisions.md`
`````markdown
---
id: decisions
title: Making decisions
summary: Choose what a program does with If, ElseIf and Else, comparisons, And, Or, Not and Select Case.
---

A program that does the same thing every time is not very useful. Real programs check something first: is the score
high enough, is the password right, did the player press the left arrow? This chapter shows how WasBas makes a
decision. You write a *condition* with comparisons, combine conditions with `And`, `Or` and `Not`, and choose one
path out of several with `If` and `Select Case`. Chapter 7 adds loops, so this chapter uses none.

## One decision

A decision asks a question that has two answers. The question is a *condition*, a statement that is either true or
false. The program runs one part of the code when the condition is true and another part when it is false. The
simplest form is `If … Then … Else … End If`:

```basic title="Adult or minor"
' Print one of two messages, depending on the age
Dim age As Integer = 16
If age >= 18 Then
    Print "You may vote."
Else
    Print "You may not vote yet."
End If
```
```output
You may not vote yet.
```

The condition is `age >= 18`, a comparison. It is true for 18 and for every larger age, and false otherwise. When it is
true, the statements between `Then` and `Else` run. When it is false, the statements between `Else` and `End If` run.
Exactly one of the two parts runs. Each part is a *branch*, and the program continues after `End If` either way.

If you only need a branch for the true case, leave out `Else`. The program then does nothing when the condition is
false:

```basic title="A message only for large numbers"
' Print a message only when the number is above 100
Dim count As Integer = 42
If count > 100 Then
    Print "That is a lot."
End If
Print "count is " & count
```
```output
count is 42
```

## Comparisons

A comparison sets two values side by side and asks how they relate. WasBas has six comparison operators:

| Operator | Question it answers |
|---|---|
| `=` | is the left value equal to the right value? |
| `<>` | is the left value not equal to the right value? |
| `<` | is the left value less than the right value? |
| `<=` | is the left value less than or equal to the right value? |
| `>` | is the left value greater than the right value? |
| `>=` | is the left value greater than or equal to the right value? |

A comparison gives a `Boolean` result, which is `True` or `False`. Inside a condition the `=` sign means "equal to".
In a statement such as `x = 5` it stores a value instead, and that statement is an *assignment*, not a comparison.
The next example uses comparisons as values:

```basic title="Comparisons as values"
' A comparison gives True or False, so it can be printed and stored
Dim x As Integer = 7
Print "x = 7 is " & (x = 7)
Print "x <> 7 is " & (x <> 7)
Print "x < 10 is " & (x < 10)
Print "x >= 8 is " & (x >= 8)
```
```output
x = 7 is True
x <> 7 is False
x < 10 is True
x >= 8 is False
```

The parentheses around each comparison are needed. The `&` operator binds more tightly than a comparison, so
`"x = 7 is " & x = 7` would first join the text and the number, and then compare the text with 7. The
[[WB2102]] example in the section on common mistakes shows what the compiler reports for that line.

Numbers of different types compare by their value. An `Integer` and a `Double` that hold the same value are equal:
`3 = 3.0` is `True`. Fractions need care, because most of them are stored with a small rounding error:

```basic title="Rounding in comparisons"
' 0.1 + 0.2 is stored as a number a little above 0.3
Dim sum As Double = 0.1 + 0.2
Print "0.1 + 0.2 = 0.3 is " & (sum = 0.3)
```
```output
0.1 + 0.2 = 0.3 is False
```

> [!WARNING]
> Do not compare two `Double` values for equality when a small difference does not matter. Compare with a range
> instead, for example `Abs(sum - 0.3) < 0.000001`, or round the numbers first. Chapter 18 covers `Abs` and rounding.

## Boolean values

The type `Boolean` stores one of two values, `True` or `False`. A new `Boolean` variable starts as `False`. `Print`
writes the words `True` and `False` without a leading space, and the `&` operator does the same:

```basic title="Boolean variables"
' A Boolean variable holds the result of a comparison
Dim isOpen As Boolean
Print "isOpen starts as " & isOpen
isOpen = 3 > 5
Print "after 3 > 5, isOpen is " & isOpen
Dim ready As Boolean = True
Print "ready: " & ready
```
```output
isOpen starts as False
after 3 > 5, isOpen is False
ready: True
```

Inside a condition, a `Boolean` variable works without a comparison. `If ready Then` does the same job as
`If ready = True Then`. A number works as a condition too. Zero counts as false, and every other number counts as true. The next
example uses that rule with a plain `Integer`:

```basic title="Numbers as conditions"
' Zero is false; any other number is true
Dim lives As Integer = 2
If lives Then Print "still playing"
lives = 0
If lives Then Print "never printed" Else Print "no lives left"
```
```output
still playing
no lives left
```

A string is not a condition. Using one is a compile error, as the common mistakes section shows.

## Combining conditions: And, Or and Not

Three operators combine conditions:

- `a And b` is `True` only when both *a* and *b* are `True`.
- `a Or b` is `True` when at least one of *a* and *b* is `True`.
- `Not a` is `True` when *a* is `False`, and `False` when *a* is `True`.

```basic title="And, Or and Not"
' Print the results for two Boolean values
Dim a As Boolean = True
Dim b As Boolean = False
Print "a And b: " & (a And b)
Print "a Or b:  " & (a Or b)
Print "Not a:   " & (Not a)
```
```output
a And b: False
a Or b:  True
Not a:   False
```

A range check reads most clearly with `And` between two comparisons, one for each end of the range:

```basic title="A range check"
' The score is valid when it is at least 0 and at most 100
Dim score As Integer = 72
If score >= 0 And score <= 100 Then
    Print "valid score: " & score
Else
    Print "score out of range"
End If
```
```output
valid score: 72
```

### Precedence

Operators with higher precedence are worked out first. In WasBas the comparisons come before `Not`, `And` and `Or`,
so a comparison needs no parentheses inside a condition. Arithmetic and `&` come before the comparisons. The next
example shows what that means:

```basic title="Comparisons before And and Not"
' Comparisons are worked out before And, Or and Not
Dim x As Integer = 4
If x > 3 And x < 10 Then Print "x is between 3 and 10"
Print "Not x = 4 is " & (Not x = 4)
Print "2 + 3 = 5 is " & (2 + 3 = 5)
```
```output
x is between 3 and 10
Not x = 4 is False
2 + 3 = 5 is True
```

`Not x = 4` means `Not (x = 4)`. Here `x = 4` is `True`, so `Not` makes the result `False`.

> [!NOTE]
> On whole numbers, `And`, `Or`, `Not` and `Xor` work bit by bit instead of as conditions. For example, `6 And 3` is 2.
> This chapter uses them only on `Boolean` values. [[operators]] describes the bit-level rules, and it also describes
> `AndAlso` and `OrElse`, which stop as soon as the answer is known.

## Several choices: ElseIf and Else

When more than two answers are possible, put `ElseIf` clauses between `If` and `Else`. The program tests the
conditions from top to bottom. The first branch whose condition is true runs, and all the others are skipped:

```syntax
If *condition* Then
    *statements*
ElseIf *condition* Then
    *statements*
Else
    *statements*
End If
```

You may write as many `ElseIf` clauses as you need. `Else` is optional, it may appear only once, and it must come
after every `ElseIf`.

```basic title="Grades from a score"
' Pick the grade for a score; the tests run from the top down
Dim score As Integer = 83
If score >= 90 Then
    Print "Grade: A"
ElseIf score >= 80 Then
    Print "Grade: B"
ElseIf score >= 70 Then
    Print "Grade: C"
Else
    Print "Grade: D or lower"
End If
```
```output
Grade: B
```

The score 83 is not at least 90, so the first test fails. It is at least 80, so the second test succeeds and its branch
runs. The tests after it are not checked at all. A score of 95 would make the first test true, and the program would
print `Grade: A` and skip the rest. The order of the tests therefore matters, and the common mistakes section shows
what goes wrong when the order is reversed.

## One line

A short decision fits on one line. The single-line form puts the condition, `Then` and the statements on the same
line, with an optional `Else` at the end:

```syntax
If *condition* Then *statement* [Else *statement*]
```

Several statements may follow `Then` when they are separated by colons. All of them belong to the `Then` part, up to
an `Else` or the end of the line:

```basic title="Single-line If"
' Short decisions can share one line; a colon adds a second statement to the Then part
Dim balance As Integer = 40
If balance < 50 Then Print "low balance" Else Print "balance ok"
Dim total As Integer = 3
If total > 2 Then Print "big": total = 0
Print "total is " & total
```
```output
low balance
big
total is 0
```

A single-line `If` cannot hold a `For`, `Do`, `While` or `Select Case` statement. Use the block form for those. The
compiler reports the mistake as [[WB1027]].

## Select Case

`If` with many `ElseIf` clauses tests one value again and again. `Select Case` is the better form when one value
decides between several answers. It compares the value with each `Case` in turn, from top to bottom. The first `Case`
that matches runs, and the rest are skipped:

```syntax
Select Case *subject*
    Case *value* [, *value*] ...
        *statements*
    Case *from* To *to*
        *statements*
    Case Is *operator* *value*
        *statements*
    Case Else
        *statements*
End Select
```

A `Case` line takes one of four forms:

- a single value, such as `Case 1`;
- a list of values separated by commas, such as `Case 6, 7`;
- a range with `To`, such as `Case 2 To 5`. Both ends belong to the range;
- a comparison with `Is`, such as `Case Is < 0`.

`Case Else` runs when no other `Case` matches. It is optional, and it must be the last `Case`. When no `Case` matches
and there is no `Case Else`, nothing in the block runs.

```basic title="Select Case with values, lists and ranges"
' Name the part of the week for a day number from 1 to 7
Dim day As Integer = 6
Select Case day
    Case 1
        Print "Monday"
    Case 2 To 5
        Print "weekday"
    Case 6, 7
        Print "weekend"
    Case Else
        Print "not a day"
End Select
```
```output
weekend
```

The comparison form is useful when the cases are ranges that are open at one end:

```basic title="Select Case with Is"
' Describe a temperature with comparisons in the Case lines
Dim temp As Integer = -4
Select Case temp
    Case Is < 0
        Print "freezing"
    Case Is < 15
        Print "cool"
    Case Is < 25
        Print "mild"
    Case Else
        Print "warm"
End Select
```
```output
freezing
```

A `Double` subject works with the same forms. `Case 2 To 4` matches any value from 2 up to 4, including fractions such
as 2.5. In the next example, 2.5 is also below 3, so the first `Case` matches and the second one is never tried:

```basic title="A Double subject"
' 2.5 is below 3, so the first matching Case runs and the others are skipped
Dim x As Double = 2.5
Select Case x
    Case Is < 3
        Print "below 3"
    Case 2 To 4
        Print "2 to 4"
    Case Else
        Print "else"
End Select
```
```output
below 3
```

The next example shows a `Select Case` that matches nothing:

```basic title="No matching Case"
' Only the first matching Case runs; with no match and no Case Else, nothing runs
Dim n As Integer = 7
Select Case n
    Case 1 To 5
        Print "small"
End Select
Print "done"
```
```output
done
```

### Text

A `String` subject works with `Case` values and ranges too. Strings are compared one UTF-16 code unit at a time, in
the order of the character codes. The comparison is case-sensitive: a capital letter has a smaller code than any
lowercase letter, so `"B" < "a"` is `True`:

```basic title="Select Case on text"
' Compare text with values and with a list of alternatives
Dim command As String = "stop"
Select Case command
    Case "go", "start"
        Print "moving"
    Case "stop"
        Print "halted"
    Case Else
        Print "unknown command"
End Select
```
```output
halted
```

The same rule holds for comparisons in conditions. The next example shows why a capital letter behaves differently:

```basic title="Capital letters sort first"
' "M" has a smaller code than "a", and "Mango" differs from "mango"
Dim word As String = "Mango"
If word < "apple" Then Print "Mango comes first"
Print "same as mango? " & (word = "mango")
```
```output
Mango comes first
same as mango? False
```

> [!NOTE]
> `Exit Select` leaves a `Select Case` block early, like `Exit For` leaves a loop. [[control-flow]] covers it with the
> other forms of control flow.

## Common mistakes

Each of the following programs has a mistake that the compiler reports. The output shows the error code. Read the
message in the IDE to find the line that needs the fix.

### A block If without End If

A block `If` needs its `End If`. Without it, the compiler reports the missing closing line:

```basic error=WB1013 title="An If without End If"
' Mistake: the block If has no End If
Dim score As Integer = 75
If score >= 50 Then
    Print "pass"
```

The compiler reports [[WB1013]], "'If' is missing its 'End If'". The fix is to add the closing line after the last
statement of the block.

### Case Else in the middle

`Case Else` catches every value that no other `Case` catches, so it must come last. A `Case` after it is an error:

```basic error=WB1017 title="Case Else before another Case"
' Mistake: Case Else stands before Case 2
Dim n As Integer = 2
Select Case n
    Case Else
        Print "other"
    Case 2
        Print "two"
End Select
```

The compiler reports [[WB1017]], "'Case Else' must be the last Case". The fix is to move `Case Else` to the bottom.

### Case outside Select Case

Each `Case` line belongs to a `Select Case` block. Written inside an `If` block, it has no block to belong to:

```basic error=WB1028 title="Case inside an If block"
' Mistake: the Case line belongs to a Select Case, not to an If
Dim n As Integer = 2
If n = 2 Then
    Case 2
        Print "two"
End If
```

The compiler reports [[WB1028]], "'Case' is only allowed inside 'Select Case'". The fix is to write `Select Case n`
where the `If` stands, or to use `If n = 2 Then` with its own statements.

### Comparing text with a number

Two values can be compared only when their types fit together. Here the `&` operator runs before the comparison, so
the line compares the text with the number 7:

```basic error=WB2102 title="A comparison joined with &"
' Mistake: & binds more tightly than =, so this compares text with 7
Dim x As Integer = 7
Print "x = 7 is " & x = 7
```

The compiler reports [[WB2102]], "Operator '=' is not defined for String and Integer". The fix is the parenthesized form
from the comparisons section: `Print "x = 7 is " & (x = 7)`.

### A string as a condition

A condition must be a `Boolean` or a number. Text is neither, even when it reads "yes":

```basic error=WB2106 title="A String as a condition"
' Mistake: the condition is text, not a Boolean
Dim answer As String = "yes"
If answer Then Print "confirmed"
```

The compiler reports [[WB2106]], "A condition must be Boolean or numeric, found String". The fix is to compare the text
with the answer you expect: `If answer = "yes" Then`.

### ElseIf after Else

`ElseIf` must come before `Else`. An `ElseIf` after it is an error:

```basic error=WB1018 title="ElseIf after Else"
' Mistake: the ElseIf stands after the Else
Dim n As Integer = 1
If n = 1 Then
    Print "one"
Else
    Print "other"
ElseIf n = 2 Then
    Print "two"
End If
```

The compiler reports [[WB1018]], "'ElseIf' cannot follow 'Else'". The fix is to move the `Else` branch to the end.

### The first true test wins

Not every mistake is an error. When the tests overlap, the first true one decides, and the others are never checked.
This version lists the tests from the smallest threshold up, so a score of 95 gets the wrong grade:

```basic title="Tests in the wrong order"
' Mistake: the test for 80 comes before the test for 90
Dim score As Integer = 95
If score >= 80 Then
    Print "Grade: B"
ElseIf score >= 90 Then
    Print "Grade: A"
End If
```
```output
Grade: B
```

The fix is to test the largest threshold first, as in the grades example earlier in this chapter.

## Summary

- A condition is true or false. `If … Then … Else … End If` runs one branch, depending on the condition.
- The comparisons `=`, `<>`, `<`, `<=`, `>` and `>=` give a `Boolean` result. In a condition, `=` means "equal to".
- `And` needs both sides to be `True`, `Or` needs one, and `Not` reverses a condition. Comparisons are worked out
  before `Not`, `And` and `Or`, but `&` is worked out before the comparisons, so parenthesize a comparison that you
  join with `&`.
- `ElseIf` clauses come before `Else`. The first true condition wins, so test the most specific condition first.
- A single-line `If` puts `Then` and the statements on one line. Colons separate several statements.
- `Select Case` compares one value with several `Case` lines. The first match runs, `To` gives an inclusive range,
  `Is` gives a comparison, and `Case Else` comes last.
- Strings compare by character code, so capital letters sort before lowercase letters.

The reference entries [[If]], [[Select]] and [[Boolean]] give every form and the exact rules.

## Exercises

1. Ask for a number with `Input` and print whether it is positive, negative or zero.
2. Store a temperature in a variable. Print "Wear a warm coat." below 10 degrees, "Take a light jacket." from 10 to 19,
   and "Shorts are fine." from 20 upward.
3. Store three integers in `a`, `b` and `c`. Print `True` when `a` is the largest of the three, and `False` otherwise.
   Use a comparison for each part of the condition.
4. Rewrite the grades example with `Select Case`, using `To` ranges for the grades A to C.
5. Store a traffic light color as text, for example `"yellow"`. Print "Go.", "Prepare to stop." or "Stop.", with
   `Case Else` for any other text.

## Solutions

### Exercise 1

Test the value against zero. The `ElseIf` tests the negative case, and `Else` catches zero:

```basic stdin="-4" title="Solution 1: sign of a number"
' Report the sign of a number that the user types
Dim number As Integer
Input "Number"; number
If number > 0 Then
    Print "positive"
ElseIf number < 0 Then
    Print "negative"
Else
    Print "zero"
End If
```
```output
Number? -4
negative
```

### Exercise 2

The thresholds come in order from the lowest, so each `ElseIf` needs only its upper limit:

```basic title="Solution 2: clothing advice"
' Choose the advice from the temperature in degrees
Dim temp As Integer = 14
If temp < 10 Then
    Print "Wear a warm coat."
ElseIf temp < 20 Then
    Print "Take a light jacket."
Else
    Print "Shorts are fine."
End If
```
```output
Take a light jacket.
```

### Exercise 3

Each part of the condition is a comparison, and `And` joins the two parts:

```basic title="Solution 3: the largest of three"
' a is the largest when it is greater than both b and c
Dim a As Integer = 7
Dim b As Integer = 3
Dim c As Integer = 5
Print "a is the largest: " & (a > b And a > c)
```
```output
a is the largest: True
```

### Exercise 4

Each grade becomes a `To` range. The ranges do not overlap, so their order does not change the result:

```basic title="Solution 4: grades with Select Case"
' The ranges pick the grade; Case Else covers scores below 70
Dim score As Integer = 83
Select Case score
    Case 90 To 100
        Print "Grade: A"
    Case 80 To 89
        Print "Grade: B"
    Case 70 To 79
        Print "Grade: C"
    Case Else
        Print "Grade: D or lower"
End Select
```
```output
Grade: B
```

### Exercise 5

The text decides which message appears. `Case Else` handles any color that the list does not name:

```basic title="Solution 5: traffic light"
' Print the instruction for a traffic light color
Dim light As String = "yellow"
Select Case light
    Case "green"
        Print "Go."
    Case "yellow"
        Print "Prepare to stop."
    Case "red"
        Print "Stop."
    Case Else
        Print "Unknown color."
End Select
```
```output
Prepare to stop.
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "07-loops"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "06-decisions", "07-loops"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 6, Making decisions" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-7: Chapter 8, Drawing on the screen

**Files:**
- Create: `documentation/wasbas-manual/en/08-drawing.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 8**

File: `documentation/wasbas-manual/en/08-drawing.md`
`````markdown
---
id: drawing
title: Drawing on the screen
summary: Open a graphics screen, choose colors with RGB, and draw points, lines, boxes and circles.
---

A picture on a screen is a grid of small dots called *pixels*. WasBas lets you set each pixel directly, but most
pictures are built from a few shapes: lines, boxes and circles. This chapter opens a graphics screen, explains how
coordinates locate a pixel, and shows the drawing commands `PSet`, `Line`, `Rect` and `Circle`. It also uses `Cls`
to clear the screen and `Flip` to show the finished picture. Chapter 7 gave the loops that repeat a drawing, and
this chapter uses them where a picture has many similar parts.

## The graphics screen

Drawing needs a graphics screen. The `Screen` statement opens one with a width and a height, both in pixels:

```syntax
Screen *width*, *height*
```

Each side must be between 16 and 2048 pixels. A width or height outside that range stops the program with a runtime
error, as the common mistakes section shows. If your program never calls `Screen`, the first drawing command opens a
screen of 640 by 360 pixels. Calling `Screen` again resizes the screen and clears it.

The examples in this chapter call `Screen 320, 180`. The next example draws the first pixels on that screen:

```basic graphics title="Pixels at the center"
' Mark the center of a 320 by 180 screen with a cross of pixels
Screen 320, 180
Cls RGB(30, 30, 60)
Dim i As Integer
For i = -20 To 20
    PSet 160 + i, 90, RGB(255, 200, 0)
    PSet 160, 90 + i, RGB(255, 200, 0)
Next
Flip
```

### Coordinates

A pixel has two coordinates, `x` and `y`. The origin, the point `0, 0`, is the top left corner. `x` grows to the right,
and `y` grows down. On a screen of 320 by 180 pixels, the first pixel is at `0, 0` and the last at `319, 179`. The cross
above is centered at `160, 90`: `160 + i` moves along the row and `90 + i` moves along the column.

Coordinates are numbers that may hold a fraction. `PSet` paints the pixel at the whole-number part of each coordinate,
so a point at `2.7, 3.9` paints the pixel at `2, 3`. Parts of a shape that lie outside the screen are not drawn, and
no error is raised.

## Colors with RGB

Every drawing command takes a color. You build a color with `RGB(red, green, blue)`, where each part is a number from 0
to 255. The function returns one whole number that holds all three parts. The next example prints four colors as
numbers:

```basic title="Colors as numbers"
' RGB mixes a color from red, green and blue values from 0 to 255
Print "red   " & RGB(255, 0, 0)
Print "green " & RGB(0, 255, 0)
Print "blue  " & RGB(0, 0, 255)
Print "white " & RGB(255, 255, 255)
```
```output
red   16711680
green 65280
blue  255
white 16777215
```

The number that `RGB` returns is written in hexadecimal as `&HRRGGBB`: the first two digits are red, the next two green,
and the last two blue. Pure red is `&HFF0000`, and that is 16711680 in decimal. You never need to type these numbers
yourself; `RGB` makes them readable in your program.

> [!NOTE]
> The `Color` statement from chapter 3 sets the colors of text, with numbers from 0 to 15. It has no effect on the
> colors that `RGB` gives to the drawing commands in this chapter.

`RGB` does not reject a value above 255. It keeps only the lowest eight bits of each value, so 256 acts like 0 and 257
acts like 1. The next example shows the effect:

```basic title="Values outside 0 to 255"
' RGB keeps only the lowest eight bits of each value, so 256 acts like 0
Print RGB(256, 0, 0)
Print RGB(255, 0, 0)
```
```output
 0
 16711680
```

> [!WARNING]
> `RGB(256, 0, 0)` does not stop the program, and it does not give the red you may expect. Check the values you pass
> to `RGB`, because the mistake gives no error message.

## Points: PSet

`PSet` paints one pixel:

```syntax
PSet *x*, *y*, *color*
```

The first example in this chapter used `PSet`. Each call changes one pixel, so a single call is hard to see on a
large screen. Shapes come from the commands below.

## Lines: Line

`Line` draws a straight line from one point to another:

```syntax
Line *x1*, *y1*, *x2*, *y2*, *color*
```

The line starts at `x1, y1` and ends at `x2, y2`. A line is one pixel wide. Chapter 24 shows how to make it thicker.
The next example draws a fan of lines from the top left corner. The counter `i` moves the end point along the bottom
edge:

```basic graphics title="A fan of lines"
' Eleven lines from the top left corner to points along the bottom edge
Screen 320, 180
Cls RGB(20, 20, 40)
Dim i As Integer
For i = 0 To 10
    Line 0, 0, i * 32, 179, RGB(255, 180, 60)
Next
Flip
```

## Boxes: Rect

`Rect` draws a rectangle from its top left corner, its width and its height:

```syntax
Rect *x*, *y*, *width*, *height*, *color* [, *filled*]
```

`filled` decides whether the box is painted in its color or only outlined. It is `True` by default, which paints a
filled box. Write `False` to draw only the outline. A width or height of 0 draws nothing, and no error is raised.

```basic graphics title="Filled and outlined boxes"
' The sixth argument decides between a filled box and an outline
Screen 320, 180
Cls RGB(20, 20, 40)
Rect 20, 40, 120, 100, RGB(70, 140, 255)
Rect 180, 40, 120, 100, RGB(255, 140, 70), False
Flip
```

The next example adds a box with a width of 0 that draws nothing. Only the first box appears:

```basic graphics title="A box with no width"
' The second box has a width of 0, so it draws nothing
Screen 320, 180
Cls RGB(20, 20, 40)
Rect 20, 40, 120, 100, RGB(70, 140, 255)
Rect 180, 40, 0, 100, RGB(255, 140, 70)
Flip
```

## Circles: Circle

`Circle` draws a circle from its center and its radius:

```syntax
Circle *x*, *y*, *radius*, *color* [, *filled*]
```

The point `x, y` is the center, not a corner. `filled` works as it does for `Rect`: `True` by default, and `False` for an
outline. A radius of 0 draws nothing. Drawn circles stack, so a later circle covers the parts of an earlier one that
it overlaps. The next example draws a target: a red disk, a white ring, another red disk and a white dot. The last
circle is an outline, which leaves the picture under it visible.

```basic graphics title="A target"
' Circles share a center; each later circle lies on top of the earlier ones
Screen 320, 180
Cls RGB(20, 20, 40)
Circle 160, 90, 80, RGB(230, 60, 60)
Circle 160, 90, 60, RGB(255, 255, 255)
Circle 160, 90, 40, RGB(230, 60, 60)
Circle 160, 90, 20, RGB(255, 255, 255)
Circle 160, 90, 84, RGB(255, 220, 90), False
Flip
```

## A picture from shapes

A house and a sun use all four commands. The sun is a circle above the house, the walls and the door are boxes, and two
lines make the roof. Each shape is one statement, and the statements follow the order in which the shapes are layered:

```basic graphics title="A house and a sun"
' Draw the sky, the sun, the house and the door in that order
Screen 320, 180
Cls RGB(135, 200, 255)
Circle 270, 40, 22, RGB(255, 220, 60)
Rect 90, 90, 140, 80, RGB(200, 150, 100)
Rect 145, 120, 30, 50, RGB(90, 60, 40)
Line 80, 90, 160, 40, RGB(120, 30, 30)
Line 160, 40, 240, 90, RGB(120, 30, 30)
Flip
```

Read the order of the statements as the order of the layers. The sky is drawn first, so every later shape lies on top of
it. A shape drawn later hides any shape it covers, and that is why the door comes after the walls.

## Showing the picture with Flip

`Flip` shows the picture that the drawing commands have made so far, and then waits for the next frame. Until a program
calls `Flip` for the first time, WasBas shows its drawings at once. After the first `Flip`, the screen changes only at
the next `Flip`. Each example in this chapter ends with `Flip`, which is the habit that the next chapter builds on.
Chapter 9 uses `Flip` in a loop, one `Flip` for each frame of an animation.

## Clearing the screen with Cls

`Cls` clears the screen. The form depends on the argument:

```syntax
Cls [*color*]
```

With a color, `Cls` fills the graphics screen with that color. Without one, it clears only the text screen, and the
pictures on the graphics screen stay. The next example shows this with a box that remains after the `Cls` without a
color:

```basic graphics title="Cls without a color"
' Cls with no color clears the text screen only, so the box stays
Screen 320, 180
Rect 20, 20, 80, 40, RGB(255, 200, 0)
Cls
Flip
```

Pictures pile up until you clear them. Each `Cls RGB(...)` at the start of a frame gives a clean background, which
chapter 9 relies on when it animates a picture.

## Common mistakes

### A screen size out of range

Each side of a `Screen` must be between 16 and 2048 pixels. A smaller size stops the program with runtime error 5,
"Illegal function call":

```basic runtime-error=5 title="A screen that is too small"
' Mistake: 10 is below the minimum of 16 pixels
Screen 10, 10
Print "never reached"
```

The fix is a size between 16 and 2048, such as `Screen 320, 180`. Runtime errors are listed in the [[runtime-errors]]
appendix.

### A missing color

`PSet`, `Line`, `Rect` and `Circle` each need a color as a required argument. `Circle` takes four required arguments,
`x`, `y`, `radius` and `color`, and one optional fifth argument, `filled`. Three arguments are therefore too few:

```basic error=WB2010 title="A Circle without a color"
' Mistake: the color argument is missing from the Circle call
Screen 320, 180
Circle 160, 90, 40
Flip
```

The compiler reports [[WB2010]], "'Circle' expects 4 to 5 argument(s) but got 3". The fix is to add the color:
`Circle 160, 90, 40, RGB(255, 255, 255)`. Add `False` after the color only when you want an outline.

### Colors above 255

Section "Colors with RGB" showed that `RGB(256, 0, 0)` is not an error. Check each value before you pass it, because a
wrong value gives a wrong color and nothing else.

## Summary

- `Screen width, height` opens a graphics screen of 16 to 2048 pixels on each side. Without it, the first drawing command
  opens a 640 by 360 screen.
- Coordinates start at the top left corner: `x` grows to the right and `y` grows down.
- `RGB(red, green, blue)` makes a color from three values from 0 to 255. The `Color` statement works only on text.
- `PSet` paints a pixel, `Line` draws a line, `Rect` draws a box from its top left corner, and `Circle` draws a circle
  around its center. Each takes a color, and `Rect` and `Circle` take an optional `filled` argument.
- `Cls color` fills the graphics screen. `Cls` without a color clears only the text.
- `Flip` shows the picture. A program that draws and then calls `Flip` shows the finished picture.

The reference entries [[Screen]], [[RGB]], [[Circle]] and [[Flip]] list every parameter and error. The commands
[[Ellipse]], [[Triangle]] and [[LineWidth]] are covered in [[drawing-commands]].

## Exercises

1. Draw a traffic light: a dark box with three circles in red, yellow and green, one above the other.
2. Draw a sky that fades from dark blue at the top to lighter blue at the bottom, with one `Line` for each row.
3. Draw a ladder of five boxes, each box wider than the one above it.
4. Print the number that `RGB(0, 128, 0)` returns.
5. Draw a smiley face: a yellow circle, two black eyes and a mouth made from one box.

## Solutions

### Exercise 1

Each light is a filled circle. The three circles share one `x`, and their `y` values step down the screen:

```basic graphics title="Solution 1: traffic light"
' A dark box holds three lights, one above the other
Screen 320, 180
Cls RGB(20, 20, 40)
Rect 130, 10, 60, 160, RGB(40, 40, 40)
Circle 160, 40, 20, RGB(230, 60, 60)
Circle 160, 90, 20, RGB(240, 200, 60)
Circle 160, 140, 20, RGB(60, 200, 90)
Flip
```

### Exercise 2

The loop counts the rows from 0 to 179. Each row gets a blue value that grows with the row, from 40 to 219:

```basic graphics title="Solution 2: a fading sky"
' One line per row; the blue part of the color grows from top to bottom
Screen 320, 180
Cls RGB(0, 0, 0)
Dim row As Integer
For row = 0 To 179
    Line 0, row, 319, row, RGB(0, 40, 40 + row)
Next
Flip
```

### Exercise 3

Each box starts 30 pixels below the one before it, and each box is 40 pixels wider than the one before it:

```basic graphics title="Solution 3: a ladder of boxes"
' Box number i is i * 40 pixels wide and starts at y = i * 30 - 10
Screen 320, 180
Cls RGB(20, 20, 40)
Dim i As Integer
For i = 1 To 5
    Rect 40, i * 30 - 10, i * 40, 20, RGB(255, 200, 0)
Next
Flip
```

### Exercise 4

The green part is 128, so the value is 128 * 256 = 32768:

```basic title="Solution 4: a color number"
' Green is the middle pair of digits, so 128 green is 128 * 256
Print "green " & RGB(0, 128, 0)
```
```output
green 32768
```

### Exercise 5

The eyes and mouth are drawn after the face, so they lie on top of it:

```basic graphics title="Solution 5: a smiley"
' The face is drawn first; the eyes and the mouth lie on top of it
Screen 320, 180
Cls RGB(60, 110, 180)
Circle 160, 90, 60, RGB(255, 220, 60)
Circle 138, 70, 7, RGB(20, 20, 20)
Circle 182, 70, 7, RGB(20, 20, 20)
Rect 125, 110, 70, 10, RGB(120, 30, 30)
Flip
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "06-decisions", "07-loops"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "06-decisions", "07-loops", "08-drawing"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 8, Drawing on the screen" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-8: Chapter 9, Moving pictures

**Files:**
- Create: `documentation/wasbas-manual/en/09-moving-pictures.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 9**

File: `documentation/wasbas-manual/en/09-moving-pictures.md`
`````markdown
---
id: moving-pictures
title: Moving pictures
summary: Build a game loop that draws a frame, reads the keyboard and shows the frame with Flip, at a steady speed.
---

A picture that moves is a series of still pictures, each one shown for a short time. A program makes the series with a
loop: each pass clears the screen, draws the scene in its new state, and calls `Flip` to show the result. This loop is
called the *game loop*, and almost every game in WasBas is built around it. This chapter builds the loop step by step.
It moves a shape with a counter, then with the time that the last frame took, and then with the keyboard. Chapter 7
gave the loops, and chapter 8 gave the drawing commands that this chapter uses.

## The game loop

A *frame* is one pass of the game loop. In each frame the program does three things: it clears the screen, it draws
the scene, and it calls `Flip` to show the frame. The next example moves a yellow ball across the screen, one step
for each frame. The `Do … Loop` has no condition, so it repeats until the program stops:

```basic graphics frames=60 title="A ball that moves"
' Each pass of the loop draws one frame and shows it with Flip
Screen 320, 180
Dim x As Integer = 30
Do
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    x += 2
    Flip
Loop
```

The loop has no `Exit` and no condition, so it would run forever. This is the endless `Do … Loop` from chapter 7, and a
game uses it on purpose. The example has a `frames=60` attribute, and that tells the handbook to stop it after 60
frames. In the IDE, the same program runs until you press Stop.

Notice the order inside the loop. `Cls` comes first, so each frame starts with a clean background. The ball is drawn
at its new position after `x += 2`, and `Flip` comes last. If `Flip` stood before the drawing, the ball would appear one
frame late.

## Frames and Flip

`Flip` ends a frame. It shows what was drawn since the previous `Flip`, and then it waits for the next frame. In a
game, each `Flip` is one step of time. The number of frames a program has shown is the number of `Flip` calls it has
made, and the handbook counts frames in the same way.

The speed of the ball in the last example depends on the frame rate. The ball moves 2 pixels per frame, so on a
display that shows 30 frames per second it crosses the screen twice as slowly as on one that shows 60. The next section
fixes that with the time that the frames take.

## Speed in pixels per second: DeltaTime

`DeltaTime` returns the number of seconds that the last frame took. Multiply a speed by `DeltaTime`, and the object
moves the same distance each second, whatever the frame rate. Before the first `Flip`, `DeltaTime` is 1/60 of a second.
The handbook's runs count each frame as exactly 1/60 of a second, so the next example moves the ball 2 pixels per
frame in the handbook and 120 pixels per second in the IDE:

```basic graphics frames=60 title="Speed in pixels per second"
' The ball moves 120 pixels each second, at any frame rate
Screen 320, 180
Const SPEED = 120
Dim x As Double = 30
Do
    x += SPEED * DeltaTime
    If x > 290 Then x = 30
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```

The position is a `Double` here, because `SPEED * DeltaTime` is a fraction of a pixel. An `Integer` variable would
round the result to a whole number and lose the movement. The statement `If x > 290 Then x = 30` starts the ball
again at the left when it reaches the right side.

> [!TIP]
> Give every speed in your game as a number of units per second, and multiply it by `DeltaTime` in the frame where the
> object moves. Then the game keeps its pace on a slow computer and on a fast one.

## Bouncing off the walls

A ball that bounces needs a second variable for its speed. When the ball reaches a wall, the program reverses the speed
instead of stopping the ball. The next example keeps the ball between the walls at x = 20 and x = 300:

```basic graphics frames=300 title="A ball that bounces"
' The ball turns around at the walls at x = 20 and x = 300
Screen 320, 180
Dim x As Double = 40
Dim speedX As Double = 150
Do
    x += speedX * DeltaTime
    If x > 300 Or x < 20 Then speedX = -speedX
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```

The condition `x > 300 Or x < 20` is true when the ball is beyond either wall. `speedX = -speedX` changes the sign, so
the ball moves the other way. Chapter 6 explains why the comparisons need no parentheses here.

## Limiting the frame rate: SetFPS

`SetFPS n` limits `Flip` to `n` frames per second. The value must be from 0 to 1000. The value 0 means that the
frame rate is the rate of the display. On a real display, the next example shows each frame for at least 1/30 of a
second:

```basic graphics frames=30 title="Limiting the frame rate"
' SetFPS caps Flip at 30 frames per second on a real display
Screen 320, 180
SetFPS 30
Dim x As Integer = 20
Do
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    x += 3
    Flip
Loop
```

The handbook's runs do not wait between frames, so `SetFPS` changes nothing in the picture that the handbook shows.

## Keys held down: KeyDown

`KeyDown(key)` returns `True` while the key is held down, and `False` as soon as the player lets it go. The key is a
number, and WasBas gives each key a constant that starts with `KEY_`. The constants used in this chapter are these:

| Constant | Key | Constant | Key |
|---|---|---|---|
| `KEY_LEFT` | left arrow | `KEY_SPACE` | space bar |
| `KEY_RIGHT` | right arrow | `KEY_A` | the A key |
| `KEY_UP` | up arrow | `KEY_D` | the D key |
| `KEY_DOWN` | down arrow | `KEY_ESCAPE` | the Esc key |

[[keys-colors]] lists every key constant. The next example moves a paddle to the left while the left arrow is held. The `hold` attribute presses the key for the
handbook's run. Each press has the form `KEY@frame+frames`: the key goes down before the frame after the given `Flip`
number, and it stays down for the given number of frames. Here the left arrow goes down before the first `Flip` and
stays down for 20 frames.

```basic graphics frames=30 hold="LEFT@0+20" title="A paddle that follows the left arrow"
' KeyDown is True while the left arrow key is held down
Screen 320, 180
Dim paddleX As Double = 160
Do
    If KeyDown(KEY_LEFT) Then paddleX -= 150 * DeltaTime
    Cls RGB(16, 24, 48)
    Rect paddleX - 30, 160, 60, 8, RGB(80, 200, 120)
    Flip
Loop
```

The left arrow is down for 20 passes of the loop, and each pass moves the paddle 2.5 pixels, so the paddle ends at
`x = 110` and the screenshot shows it 50 pixels left of its start. Holding the key longer moves it farther, and the
IDE reads the real keyboard in the same way. [[KeyHit]] is the companion function: it returns `True` once for each
press of a key, and a program uses it for actions that should happen once, such as firing a shot.

## Typed keys: InKey

`InKey` reads the keys that the player has typed. Each call returns the next typed character, or `""` when no key is
waiting. A call takes one character out of the queue, so a game that reads `InKey` once per frame handles at most one
key per frame. The handbook can put characters into that queue with the `keys` attribute of the example, which makes
the next example reproducible: the box moves ten steps to the right.

```basic graphics frames=40 keys="dddddddddd" title="Typed keys move the box"
' InKey returns one typed character per call; a and d move the box
Screen 320, 180
Dim x As Integer = 100
Dim k As String
Do
    k = InKey
    If k = "a" Then x -= 10
    If k = "d" Then x += 10
    Cls RGB(16, 24, 48)
    Rect x, 150, 40, 10, RGB(80, 200, 120)
    Flip
Loop
```

The `keys` attribute feeds the characters into the queue in the order they are written, and each `InKey` takes one of
them. The characters are case-sensitive, so `"D"` is not `"d"`. The arrow keys send two characters each: a NUL
character and a code. Use `KeyDown` for the arrow keys, and `InKey` for the letters and digits that the player types.

> [!NOTE]
> The `hold` attribute presses keys for `KeyDown` and `KeyHit`, and the `keys` attribute types characters for `InKey`.
> `KeyDown` reports a key while it is held, and `InKey` reports each character once. Choose the one that matches the
> action: holding to move, typing to choose.

## Common mistakes

### Forgetting Cls

A frame that is not cleared keeps the drawings of the frames before it, and every position that the ball has visited
stays on the screen. The next example is a mistake on purpose, so that you can see the trail:

```basic graphics frames=40 title="Without Cls the ball leaves a trail"
' Mistake: the screen is never cleared, so each frame adds to the last one
Screen 320, 180
Dim x As Integer = 30
Do
    Circle x, 90, 12, RGB(255, 200, 0)
    x += 4
    Flip
Loop
```

The fix is `Cls RGB(16, 24, 48)` as the first statement of the loop body. The program runs without an error in both
versions, so the trail is the only sign of the mistake.

### A frame rate out of range

`SetFPS` accepts values from 0 to 1000. A larger value stops the program with runtime error 5, "Illegal function
call":

```basic runtime-error=5 title="SetFPS above 1000"
' Mistake: 2000 frames per second is above the limit of 1000
Screen 320, 180
SetFPS 2000
Flip
```

The fix is a value from 0 to 1000, and 0 for the rate of the display. The list of runtime errors is in the
[[runtime-errors]] appendix.

### A misspelled key constant

A key constant that is not declared stops the compiler with an error about the name. The next program misspells
`KEY_LEFT` as `KEY_LEFTT`:

```basic error=WB2001 title="A misspelled key name"
' Mistake: KEY_LEFTT is not a key constant; the name is KEY_LEFT
Screen 320, 180
Dim paddleX As Double = 160
Do
    If KeyDown(KEY_LEFTT) Then paddleX -= 3
    Flip
Loop
```

The compiler reports [[WB2001]], "'KEY_LEFTT' is not declared". The fix is to write the name as it appears in the
table of key constants above.

## Summary

- A game loop repeats the same three steps in each frame: clear the screen, draw the scene, and call `Flip`.
- `Flip` shows the frame and waits for the next one. Each call is one frame.
- `DeltaTime` is the time the last frame took, in seconds. Multiply a speed by it to move objects at the same pace on
  any display.
- `SetFPS` caps the frame rate. The values run from 0, the display rate, to 1000.
- `KeyDown(KEY_…)` is `True` while a key is held. `KeyHit` reports each press once.
- `InKey` returns the next typed character, or `""`. The `keys` attribute of an example feeds characters to it.

The reference entries [[Flip]], [[DeltaTime]], [[SetFPS]] and [[KeyDown]] list every rule. Chapter 10 builds a game
from these parts.

## Exercises

1. Change the ball of the speed example so that it moves 200 pixels per second.
2. Change the typed-keys example so that the box stops at the right edge, at x = 280, and does not move past the
   left edge, at x = 0.
3. Make the bouncing ball bounce off the top and bottom walls as well. Use one speed for each direction.
4. Stop a moving ball after 100 frames, with a counter and `Exit Do`. Then print how many frames the loop drew.
5. Show a ball only while the space bar is held down.

## Solutions

### Exercise 1

Only the constant changes. The ball covers 200 pixels in each second:

```basic graphics frames=60 title="Solution 1: 200 pixels per second"
' The ball moves 200 pixels each second, at any frame rate
Screen 320, 180
Const SPEED = 200
Dim x As Double = 30
Do
    x += SPEED * DeltaTime
    If x > 290 Then x = 30
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```

### Exercise 2

The condition on each key stops the change at the edge. The example sends 20 presses of the D key, so the box
reaches its limit before the frames run out:

```basic graphics frames=40 keys="dddddddddddddddddddd" title="Solution 2: the box stops at the edge"
' a and d move the box, but never past x = 0 or x = 280
Screen 320, 180
Dim x As Integer = 100
Dim k As String
Do
    k = InKey
    If k = "a" And x > 0 Then x -= 10
    If k = "d" And x < 280 Then x += 10
    Cls RGB(16, 24, 48)
    Rect x, 150, 40, 10, RGB(80, 200, 120)
    Flip
Loop
```

### Exercise 3

The ball needs a second position and a second speed. The reversal conditions for `y` work like the ones for `x`:

```basic graphics frames=300 title="Solution 3: bouncing in two directions"
' The ball bounces off the side walls and off the floor and the ceiling
Screen 320, 180
Dim x As Double = 40
Dim y As Double = 40
Dim speedX As Double = 150
Dim speedY As Double = 100
Do
    x += speedX * DeltaTime
    y += speedY * DeltaTime
    If x > 300 Or x < 20 Then speedX = -speedX
    If y > 160 Or y < 20 Then speedY = -speedY
    Cls RGB(16, 24, 48)
    Circle x, y, 12, RGB(255, 200, 0)
    Flip
Loop
```

### Exercise 4

This program is not a graphics example, so it has no `frames` attribute. The loop ends with `Exit Do` when the counter
reaches 100. `Flip` still runs in every frame, so the 100th frame is drawn before the loop ends:

```basic title="Solution 4: stop after 100 frames"
' The loop ends with Exit Do after 100 frames; Flip runs in every frame
Dim frame As Integer
Dim x As Integer = 20
Screen 320, 180
Do
    frame += 1
    x += 2
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
    If frame = 100 Then Exit Do
Loop
Print "frames drawn: " & frame
```
```output
frames drawn: 100
```

### Exercise 5

The circle is drawn only when `KeyDown` is `True`. The space bar goes down before frame 10 and stays down for 25
frames, so the frames from 10 on show the ball, and the final frame of the screenshot shows it too:

```basic graphics frames=30 hold="SPACE@10+25" title="Solution 5: a ball while space is held"
' The ball appears while the space bar is held down
Screen 320, 180
Do
    Cls RGB(16, 24, 48)
    If KeyDown(KEY_SPACE) Then Circle 160, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "06-decisions", "07-loops", "08-drawing"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "06-decisions", "07-loops", "08-drawing", "09-moving-pictures"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 9, Moving pictures" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M5-9: Chapter 10, Your first game

**Files:**
- Create: `documentation/wasbas-manual/en/10-first-game.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `start` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 10**

File: `documentation/wasbas-manual/en/10-first-game.md`
`````markdown
---
id: first-game
title: Your first game
summary: Build a catch-the-stars game one step at a time, from a basket on the screen to a finished game with lives and a score.
---

This chapter builds a small game called *catch the stars*. A star falls from the top of the screen, and the player
moves a basket left and right to catch it. Each caught star adds a point to the score. A star that falls past the
basket costs a life, and the game ends when the lives are used up. The game uses every idea of the first nine
chapters: the screen and the drawing commands, variables, decisions, loops, the game loop, `DeltaTime` and the keys.

You build the game in five steps. Each step is a complete program that you can run, and each one adds one idea to the
step before it:

| Step | What it adds |
|---|---|
| 1 | a screen with the basket |
| 2 | a star that falls at a steady speed |
| 3 | the basket moves with the keys |
| 4 | a caught star adds a point, and a new star starts at the top |
| 5 | a missed star costs a life, and the game ends |

After the five steps, the finished game is shown in full, with a score bar and a row of lives. The handbook's examples
press keys for you with the `keys` attribute, so you can see the basket move in each step. In the IDE, type a and d to
move the basket yourself. Type the letters in lower case, because `"a"` and `"A"` are different characters.

## Step 1: the basket

The first step opens the screen and draws the basket near the bottom. It draws one frame and stops:

```basic graphics frames=1 title="Step 1: the basket"
' Step 1: open the screen and draw the basket near the bottom
Screen 320, 240
Cls RGB(16, 24, 48)
Rect 128, 210, 60, 12, RGB(200, 150, 80)
Flip
```

The basket is a box 60 pixels wide and 12 pixels high. Its top left corner is at `128, 210`, so it sits at the bottom of
the screen. The `x` position starts at a multiple of 4, because the basket moves 4 pixels at a time and the edges of the
screen then match its limits exactly. The screen is 240 pixels high, which leaves room below the basket. Every later step uses this screen size.

## Step 2: a falling star

The star falls at a steady speed. The speed is a constant of 120 pixels per second, and the position of the star is a
`Double`, because `STAR_SPEED * DeltaTime` is a fraction of a pixel. When the star passes the bottom of the screen, the
program starts it again at the top. The example runs for 90 frames:

```basic graphics frames=90 title="Step 2: a falling star"
' Step 2: a star falls at 120 pixels per second
Screen 320, 240
Const STAR_SPEED = 120
Dim starY As Double
Do
    starY += STAR_SPEED * DeltaTime
    If starY > 240 Then starY = 0
    Cls RGB(16, 24, 48)
    Rect 128, 210, 60, 12, RGB(200, 150, 80)
    Circle 90, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

The star is a circle with a radius of 6 pixels. Its `x` position is 90, which is outside the basket for now. Step 4
gives the star a changing `x` position.

## Step 3: moving the basket

The basket moves with the A and D keys. `InKey` returns the next typed character, or `""` when none is waiting. The
program reads one character per frame and moves the basket 4 pixels for each `a` or `d`. The two checks `basketX > 0`
and `basketX < 260` keep the basket inside the screen. The example types twelve `d` characters, so the basket moves
right by 48 pixels:

```basic graphics frames=60 keys="dddddddddddd" title="Step 3: the basket moves"
' Step 3: the A and D keys move the basket, and it stays on the screen
Screen 320, 240
Dim basketX As Integer = 128
Dim k As String
Do
    k = InKey
    If k = "a" And basketX > 0 Then basketX -= 4
    If k = "d" And basketX < 260 Then basketX += 4
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Flip
Loop
```

The variable `k` holds the character of this frame. Call `InKey` once per frame and store the result. A second call in
the same frame would take a second character out of the queue.

## Step 4: catching a star

Now the star and the basket meet. Each time the star passes the basket line, the program compares the star's `x`
position with the basket. When the star is over the basket, the score goes up by one. Either way, a new star starts
at the top, at a new `x` position. The score is shown as a bar at the top left: each point makes the bar 10 pixels
wider.

The new position comes from `(starX * 7 + 37) Mod 280 + 20`. This formula is not random. It gives a different
number from 20 to 299 each time, so the stars do not all fall in the same column. [[math]] explains `Rnd`, which gives
real random numbers.

The example types ten `a` characters. The basket moves to `x = 88`, which still covers the first star at `x = 90`.
That star reaches the basket after 106 frames and is caught. The example runs for 150 frames, so the second star is
still falling in the picture:

```basic graphics frames=150 keys="aaaaaaaaaa" title="Step 4: catching a star"
' Step 4: a caught star adds a point, and a new star starts at the top
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim k As String
Do
    k = InKey
    If k = "a" Then basketX -= 4
    If k = "d" Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect 10, 10, score * 10, 8, RGB(255, 220, 60)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

The test `starY > 210` is true when the star has passed the top of the basket. The inner test checks the basket. A star
that is not caught also starts again, so the program does not count misses yet. Step 5 adds that.

## Step 5: lives and the end of the game

A missed star costs a life. The game starts with three lives, and the loop runs as long as one is left. When the loop
ends, the program prints the final score. This version has no drawing for the lives, so it runs in the handbook as an
ordinary program with output. The keys make the same moves as in step 4, and the output shows the game's end:

```basic keys="aaaaaaaaaa" title="Step 5: lives and the end of the game"
' Step 5: a missed star costs a life, and the game ends when the lives run out
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim lives As Integer = 3
Dim k As String
Do While lives > 0
    k = InKey
    If k = "a" Then basketX -= 4
    If k = "d" Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1 Else lives -= 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
Print "Game over. Score: " & score
```
```output
Game over. Score: 5
```

The `Do While lives > 0` loop tests its condition before each frame, so the game stops as soon as the last life is
lost. The single-line `If` on the catch test adds a point when the star is over the basket, and takes a life when
it is not. The stars come in this order: 90, 127, 106, 239, 50, 127, 106, 239. The basket covers 88 to 148, so the
first three and the sixth and seventh stars are caught, and the fourth, fifth and eighth are missed. The game ends
after the eighth star with a score of 5.

The step 5 program prints its result as text, so the handbook can compare it with the expected output. The finished
game below draws the lives and the score instead, and it stops after 150 frames.

> [!NOTE]
> The listings of steps 1 to 4 run in the handbook for a fixed number of frames. In the IDE, each one runs until you
> press Stop. Step 5 ends by itself, because the lives run out.

## The finished game

The finished game combines the steps. It keeps the basket inside the screen, it draws the score as a bar and the lives
as small red circles, and the loop ends when the lives are used up. Type a and d to move the basket. The example types
ten `a` characters, and it runs for 150 frames:

```basic graphics frames=150 keys="aaaaaaaaaa" title="Catch the stars"
' The finished game: catch falling stars, keep your lives, watch the score bar
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim lives As Integer = 3
Dim i As Integer
Dim k As String
Do While lives > 0
    k = InKey
    If k = "a" And basketX > 0 Then basketX -= 4
    If k = "d" And basketX < 260 Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1 Else lives -= 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect 10, 10, score * 10, 8, RGB(255, 220, 60)
    For i = 1 To lives
        Circle 300 - i * 14, 14, 5, RGB(255, 80, 80)
    Next
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

The finished game has no `Sub` or `Function`. Procedures, which split a program into named parts, are covered in
[[procedures]]. Every part here is one of the ideas of the first nine chapters.

## Common mistakes

### A misspelled variable

A name that the program never declares is an error. This version of the basket loop writes `basketPos` where the
program declares `basketX`:

```basic error=WB2001 title="A name that was never declared"
' Mistake: the program declares basketX, but the loop changes basketPos
Screen 320, 240
Dim basketX As Integer = 128
Do
    basketPos += 4
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Flip
Loop
```

The compiler reports [[WB2001]], "'basketPos' is not declared". The fix is to use the name that you declared, or to
declare the new name with `Dim` before the loop.

### A fraction stored in an Integer

The star position in step 2 is a `Double` for a reason. An `Integer` keeps no fraction, so a small step is rounded
away. The next program adds 0.4 three times to an `Integer`:

```basic title="A fraction stored in an Integer"
' Mistake: each 0.4 is rounded to 0, so the Integer never grows
Dim x As Integer = 0
Dim i As Integer
For i = 1 To 3
    x += 0.4
Next
Print "x is " & x
```
```output
x is 0
```

The compiler gives a warning, WB3101, about the implicit rounding, and the program still runs. Heed the warning. The
fix is a `Double` for the position, as in step 2. The drawing commands take `Double` coordinates, so a position kept
as a `Double` is not rounded at all.

### Reading the keys more than once in a frame

A frame that calls `InKey` twice takes two characters out of the queue, so the basket can skip a key that the player
typed. Read the keys once, at the top of each frame, into a variable such as `k`, and test that variable for the rest
of the frame.

## Summary

- A game is a loop: each frame reads the input, updates the positions, draws the scene and calls `Flip`.
- `DeltaTime` keeps the speed of the star the same on every display.
- `InKey` returns the next typed character. Read it once per frame into a variable.
- Decisions with `If` decide whether the basket is inside the screen, whether a star is caught, and whether the game
  is over.
- The `Do While` loop ends the game when the lives run out. The finished game also draws the score and the lives.

## Exercises

1. Make the basket 80 pixels wide, and change the catch test so that it still covers the whole basket.
2. The star falls at 180 pixels per second instead of 120. Print the number of frames the first star needs to reach
   the basket. Use the same keys as step 4.
3. Print the x positions of the next five stars, after the one at `x = 90`.
4. Move the basket with the arrow keys: `KeyDown(KEY_LEFT)` moves it left and `KeyDown(KEY_RIGHT)` moves it right.
   Use the `hold` attribute to press the arrow keys in the example.
5. Give the player five lives instead of three. Print the final score when the game ends. Use the same keys as step 5.

## Solutions

### Exercise 1

The basket is wider, so the right edge of the catch test moves with it. The basket also moves within the screen up to
`x = 240`, which keeps all 80 pixels visible:

```basic graphics frames=150 keys="aaaaaaaaaa" title="Solution 1: a wider basket"
' The basket is 80 pixels wide; the catch test uses the new width
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim k As String
Do
    k = InKey
    If k = "a" And basketX > 0 Then basketX -= 4
    If k = "d" And basketX < 240 Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 80 Then score += 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect 10, 10, score * 10, 8, RGB(255, 220, 60)
    Rect basketX, 210, 80, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

### Exercise 2

At 180 pixels per second the star moves 3 pixels in each frame. The condition `starY > 210` first holds at frame 71,
because 3 times 71 is 213. The program counts the frames until then, and it leaves the loop at once:

```basic keys="aaaaaaaaaa" title="Solution 2: frames until the first catch"
' Count the frames until the first star reaches the basket
Screen 320, 240
Const STAR_SPEED = 180
Dim basketX As Integer = 128
Dim starY As Double
Dim frames As Integer
Dim k As String
Do
    k = InKey
    If k = "a" Then basketX -= 4
    frames += 1
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then Exit Do
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle 90, starY, 6, RGB(255, 230, 90)
    Flip
Loop
Print "the first star reached the basket after " & frames & " frames"
```
```output
the first star reached the basket after 71 frames
```

### Exercise 3

Each new position comes from the formula of step 4. The loop applies the formula five times and prints each result:

```basic title="Solution 3: the next five star positions"
' Apply the step 4 formula five times, starting from the first star at x = 90
Dim starX As Integer = 90
Dim i As Integer
For i = 1 To 5
    starX = (starX * 7 + 37) Mod 280 + 20
    Print "star at " & starX
Next
```
```output
star at 127
star at 106
star at 239
star at 50
star at 127
```

### Exercise 4

The keys are held down rather than typed, so the program uses `KeyDown`. The `hold` attribute presses the left arrow
for 20 frames from the start, and the right arrow for 10 frames from frame 25. The left press moves the basket 60
pixels left, from 128 to 68, and the right press moves it 30 pixels right, so the basket ends at `x = 98`:

```basic graphics frames=40 hold="LEFT@0+20 RIGHT@25+10" title="Solution 4: the arrow keys"
' KeyDown moves the basket while an arrow key is held down
Screen 320, 240
Dim basketX As Double = 128
Do
    If KeyDown(KEY_LEFT) And basketX > 0 Then basketX -= 3
    If KeyDown(KEY_RIGHT) And basketX < 260 Then basketX += 3
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Flip
Loop
```

### Exercise 5

Five lives let the player miss two more stars than before. The stars come in the same order as before, and the basket
covers 88 to 148. Counting from the first star, stars 4, 5, 8, 9 and 12 are missed, and the fifth miss, on star 12,
ends the game. The player catches the other seven stars, so the score is 7:

```basic keys="aaaaaaaaaa" title="Solution 5: five lives"
' Five lives: the game ends when the fifth life is lost
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim lives As Integer = 5
Dim k As String
Do While lives > 0
    k = InKey
    If k = "a" Then basketX -= 4
    If k = "d" Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1 Else lives -= 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
Print "Game over. Score: " & score
```
```output
Game over. Score: 7
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "06-decisions", "07-loops", "08-drawing", "09-moving-pictures"]},
```
New:
```json
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["01-welcome", "02-ide", "03-first-program", "04-variables", "05-input", "06-decisions", "07-loops", "08-drawing", "09-moving-pictures", "10-first-game"]},
```

- [ ] **Step 3: Run the full build (the part's PDF, H-20)**

```bash
npm run build:wasbas-manual
```
Expected: exit 0 and the lines `pdf: <N> pages, <M> bytes` and `pdf: <k> fonts embedded`; no Type 3 font for Inter (B4). `pending link` lines are expected until M9.

- [ ] **Step 4: Check freshness and run the tests**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
```
Expected: `wasbas-manual: up to date` and `ok` for every package.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 10, Your first game and the part PDF" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`, including `wasbas-handbook.pdf`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

