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
  lambdas, collections and exceptions. A library adds 2D and 3D graphics, physics, sound and input from the
  keyboard, the mouse and gamepads.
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
