# WasBas Handbook — Part M9: Part V, Reference A–Z, and the appendices

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the complete content of Part V, Reference A–Z, and the appendices, in the approved style of the M4 sample (Part 0 H-18), with every example proven on the interpreter.

**Architecture:** Part 0 §20.3. Each task writes one Markdown file of the handbook, lists it in `manual.json`, builds the text outputs and screenshots without the PDF (`--no-pdf`, M4b B1), runs the manual tests and commits. The last task builds the PDF of the part (H-20). The Markdown below is byte-identical to the files the dry run built and proved; this plan was generated from them by `C:/disposable/wasbas/manual/m5plan/gen-content-plan.mjs`.

**Tech Stack:** Markdown with the handbook extensions (Part 0 §4), `node scripts/wasbas-manual/build.mjs`, Go tests in `internal/wasbas/manual`, Git Bash.

**Files:**
- `documentation/wasbas-manual/en/ref/a.md`: Reference A, Abs to Atn
- `documentation/wasbas-manual/en/ref/b.md`: Reference B, Beep to ByVal
- `documentation/wasbas-manual/en/ref/c.md`: Reference C, Call to CType
- `documentation/wasbas-manual/en/ref/d.md`: Reference D, Data to DrawText
- `documentation/wasbas-manual/en/ref/e.md`: Reference E, Ellipse to Exp
- `documentation/wasbas-manual/en/ref/f.md`: Reference F, False to Function (rewritten)
- `documentation/wasbas-manual/en/ref/g.md`: Reference G, GetPixel to GoTo
- `documentation/wasbas-manual/en/ref/i.md`: Reference I, If to IsNot
- `documentation/wasbas-manual/en/ref/j.md`: Reference J, JoyAxis to JoyDown
- `documentation/wasbas-manual/en/ref/k.md`: Reference K, KeyDown to KeyHit
- `documentation/wasbas-manual/en/ref/l.md`: Reference L, LBound to LTrim
- `documentation/wasbas-manual/en/ref/m.md`: Reference M, Map to MyBase
- `documentation/wasbas-manual/en/ref/n.md`: Reference N, New to Nothing
- `documentation/wasbas-manual/en/ref/o.md`: Reference O, On to OrElse
- `documentation/wasbas-manual/en/ref/p.md`: Reference P, PlaySound to PSet
- `documentation/wasbas-manual/en/ref/q.md`: Reference Q, Queue to QUOTE
- `documentation/wasbas-manual/en/ref/r.md`: Reference R, Randomize to RuntimeError
- `documentation/wasbas-manual/en/ref/s.md`: Reference S, Screen to Sub
- `documentation/wasbas-manual/en/ref/t.md`: Reference T, TAB to TypeOf
- `documentation/wasbas-manual/en/ref/u.md`: Reference U, UBound to Until
- `documentation/wasbas-manual/en/ref/v.md`: Reference V, Val to Vec3
- `documentation/wasbas-manual/en/ref/w.md`: Reference W, Wend to Width
- `documentation/wasbas-manual/en/ref/x.md`: Reference X, Xor
- `documentation/wasbas-manual/en/appendix/a-compile-errors.md`: Appendix A, Compile errors (rewritten)
- `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`: Appendix B, Runtime errors
- `documentation/wasbas-manual/en/appendix/c-operators-keywords.md`: Appendix C, Operators and keywords
- `documentation/wasbas-manual/en/appendix/d-keys-colors.md`: Appendix D, Keys, colors and screen
- `documentation/wasbas-manual/en/appendix/e-differences.md`: Appendix E, Differences from QBasic and Visual Basic
- `documentation/wasbas-manual/en/appendix/f-glossary.md`: Appendix F, Glossary
- `documentation/wasbas-manual/manual.json`: the part's chapter list and `"coverage": "complete"`
- `ui/wasbas-manual/**`: generated outputs (HTML fragments, JSON, screenshots, `build.json`, and in the last task the PDF)

---

## Part 0 change requests

None.

**Rules for the executor:** apply every File/Edit block with `C:/disposable/wasbas/plan-dryrun/apply-step.mjs`, never by retyping; run each command from the repo root; stop and report on any build error or failing test; commit only with `commit-paths.sh` (Part 0 §14). Other sessions commit to main in the same checkout.

### Task M9-1: Reference A, Abs to Atn

**Files:**
- Create: `documentation/wasbas-manual/en/ref/a.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference A**

File: `documentation/wasbas-manual/en/ref/a.md`
`````markdown
---
id: reference-a
title: Abs to Atn
summary: The keywords and builtins from Abs to Atn, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with A. Each entry gives the form, the
rules and an example.

## Abs {#ref-abs}

{{signatures Abs}}

Returns the absolute value of *x*: a positive number stays the same, and a negative number loses its minus sign.
`Abs` keeps the type of its argument.

#### Parameters
- *x* — the number to measure. It can be an `Integer`, a `Long`, a `Single` or a `Double`, and the result has the same
  type.

#### Returns
A number of the same type as *x*. `Abs(-2.5)` is the `Double` 2.5, and `Abs(-5)` is the `Integer` 5.

#### Errors
- Runtime error [[rt6]] (Overflow) when `Option Checked` is on and *x* is the smallest `Integer` or `Long`. The positive
  partner of that value does not fit in its type.

#### Remarks
- Without `Option Checked On`, the smallest `Integer` stays negative: `Abs(-2147483648)` is -2147483648. Integer
  arithmetic wraps around by default, as [[Option]] explains.
- `Abs` does not change *x*. It returns a new value.
- `Single` and `Double` values never overflow here, so `Abs` of a `Double` has no error case.

#### Example
```basic
' Abs keeps the type of its argument
Dim height As Integer = -350
Dim drop As Double = -2.5
Dim depth As Long = -5000000000
Print "height: " & Abs(height)
Print "drop: " & Abs(drop)
Print "depth: " & Abs(depth)
```
```output
height: 350
drop: 2.5
depth: 5000000000
```

With `Option Checked On`, the same negation of the smallest `Integer` stops the program instead of wrapping:

```basic runtime-error=6
' With Option Checked On, the smallest Integer has no positive partner
Option Checked On
Dim low As Integer = -2147483647 - 1
Print "low: " & low
Print Abs(low)
```
```output
low: -2147483648
```

#### See also
[[Sgn]] · [[Int]] · [[Fix]] · [[Option]] · [[math]]

## And {#ref-and}

*Operator*

```syntax
*left* And *right*
```

Combines two values. When both sides are `Boolean`, the result is a `Boolean` that is `True` only when both sides are
`True`. When the sides are whole numbers, `And` combines them bit by bit.

#### Parameters
- *left*, *right* — the two values. Both can be `Boolean`, or whole numbers of type `Integer` or `Long`. A `Boolean`
  may stand next to a number: `True` counts as -1 there.

#### Returns
A `Boolean` when both sides are `Boolean`. Otherwise a whole number of the wider integer type, `Long` if either side
is a `Long`.

#### Errors
- Compile error [[WB2102]] when an operand is neither a `Boolean` nor a whole number, for example a `String`.

#### Remarks
- `True` is -1 and `False` is 0, so `And` on two Booleans gives the same answer as on bits: `True And False` is
  `False`.
- Bit by bit, `6 And 3` is 2, because 110 and 011 share only the bit for 2. `5 And 4` is 4.
- `And` binds more tightly than `Or` and less tightly than comparisons, so `a > 0 And b > 0` needs no parentheses.
  The chapter [[operators]] lists the full order.
- Both sides of `And` are always evaluated. [[AndAlso]] skips the right side when the left side is `False`.

#### Example
```basic
' And on Booleans is logical; on whole numbers it works bit by bit
Dim a As Boolean = True
Dim b As Boolean = False
Print "a And b: " & (a And b)
Print "6 And 3: " & (6 And 3)
Print "5 And 4: " & (5 And 4)
Print "both positive: " & (4 > 0 And 9 > 0)
```
```output
a And b: False
6 And 3: 2
5 And 4: 4
both positive: True
```

#### See also
[[AndAlso]] · [[Or]] · [[Not]] · [[Boolean]] · [[operators]]

## AndAlso {#ref-andalso}

*Operator*

```syntax
*left* AndAlso *right*
```

The logical `And` that stops early. When *left* is `False`, the result is `False` and *right* does not run. When
*left* is `True`, the result is the value of *right*.

#### Parameters
- *left*, *right* — the conditions. Both must be `Boolean`.

#### Returns
A `Boolean`.

#### Errors
- Compile error [[WB2102]] when an operand is not a `Boolean`. `AndAlso` has no bit-by-bit form, so `6 AndAlso 3` does
  not compile.

#### Remarks
- Put the test that guards a risky expression on the left. In `divisor <> 0 AndAlso total \ divisor > 2`, the division
  runs only when `divisor` is not zero.
- A function call on the right side runs only when the left side is `True`. A call that changes a variable therefore
  changes it only in that case.
- [[OrElse]] is the same form for `Or`: it skips its right side when the left side is `True`.
- Use [[And]] when both sides must be evaluated, or when the operands are whole numbers.

#### Example
```basic
' AndAlso does not divide by a zero divisor, because the left side is False
Dim divisors(1) As Integer
divisors(0) = 4
divisors(1) = 0
Dim i As Integer
For i = 0 To 1
    If divisors(i) <> 0 AndAlso 12 \ divisors(i) = 3 Then
        Print "12 \ " & divisors(i) & " is 3"
    Else
        Print "skipped divisor " & divisors(i)
    End If
Next
```
```output
12 \ 4 is 3
skipped divisor 0
```

> [!QBASIC]
> QBasic has `AND` but no short-circuit form. Its `AND` always evaluates both sides. `AndAlso` comes from Visual Basic
> .NET, where it works the same way.

#### See also
[[And]] · [[OrElse]] · [[If]] · [[Boolean]] · [[control-flow]]

## As {#ref-as}

*Keyword*

```syntax
Dim *name* As *type*
Function *name*(*parameter* As *type*) As *type*
Catch *name* As *type*
For Each *item* As *type* In *source*
```

Gives a name its type. The name can be a variable, an array, a parameter, the result of a function, the variable of a
`Catch` clause or the item of a `For Each` loop. The type follows `As`, for example `Integer`, `String`, a `TYPE` or a
class.

#### Parameters
- *name*, *item* — the name that gets the type.
- *type* — the type. A `Dim` can also create an object with `As New`, as in `Dim counter As New Counter(10)`.

#### Errors
- Compile error [[WB2009]] when a `Dim` has neither `As` nor an initializer, because WasBas cannot tell the type.
- A `Catch` variable must have an exception class as its type. Any other type is compile error [[WB2401]].

#### Remarks
- `Dim a, b As Integer` gives both names the type `Integer`. The `As` applies to every name before it that has no type
  of its own.
- A `Dim` can set a start value after the type: `Dim n As Integer = 5`. Without `As`, the type comes from the
  initializer: `Dim n = 5` is an `Integer`, and `Dim s = "text"` is a `String`.
- A function gives its result type after the parameter list, as in `Function Area(w As Integer) As Integer`.
- The type of a variable never changes. Assigning a value of another type either converts it or is a compile error.
  The chapter [[variables]] explains the conversions.

#### Example
```basic
' As gives a variable, a parameter and a result their types
Function Area(w As Integer, h As Integer) As Integer
    Return w * h
End Function
Dim rooms(1) As Integer
rooms(0) = Area(3, 4)
rooms(1) = Area(2, 5)
Print "rooms: " & rooms(0) & " and " & rooms(1)
```
```output
rooms: 12 and 10
```

#### See also
[[Dim]] · [[Function]] · [[Catch]] · [[For]] · [[Class]] · [[types]]

## Asc {#ref-asc}

{{signatures Asc}}

Returns the code of the first character of *s*. The code is the UTF-16 code unit of that character, so `Asc("A")` is 65
and `Asc("a")` is 97.

#### Parameters
- *s* — the string. Only its first code unit is read.

#### Returns
An `Integer` from 0 to 65535.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *s* is the empty string, because it has no first character.

#### Remarks
- `Asc` is the reverse of [[Chr]]. For any one character inside the Basic Multilingual Plane, `Chr(Asc(c))` gives `c`
  back.
- A character outside the Basic Multilingual Plane, such as an emoji, takes two code units. `Asc` returns the first of
  them, which is the high surrogate.
- `Asc` reads the code of one character. To find the position of a character in a string, use [[InStr]].

#### Example
```basic
' Asc gives the code of the first character; Chr turns a code back into a character
Dim word As String = "Basic"
Print "first code: " & Asc(word)
Print "letter 3 code: " & Asc(Mid(word, 3, 1))
Print "back again: " & Chr(Asc(word))
```
```output
first code: 66
letter 3 code: 115
back again: B
```

```basic runtime-error=5
' Asc needs one character to read, and an empty string has none
Dim empty As String
Print "code: " & Asc(empty)
```

#### See also
[[Chr]] · [[Len]] · [[Mid]] · [[strings]]

## Atn {#ref-atn}

{{signatures Atn}}

Returns the arc tangent of *x* in radians: the angle whose tangent is *x*. The result lies between -π/2 and π/2, which
is about -1.5708 and 1.5708.

#### Parameters
- *x* — the tangent of the angle, a `Double`. An `Integer`, `Long` or `Single` value is converted to `Double` first.

#### Returns
A `Double` angle in radians.

#### Errors
None.

#### Remarks
- The angle is in radians, not degrees. A full turn is 2 × π. `Atn(1)` is π/4, so `4 * Atn(1)` is π.
- To turn an angle in radians into degrees, multiply it by 180 and divide by π, as the example does.
- For the reverse direction, see [[Cos]], [[Sin]] and [[Tan]]. The chapter [[math]] shows how the trigonometric
  functions fit together.

#### Example
```basic
' Four times Atn(1) is pi; a 45 degree slope comes out of Atn(1) too
Dim pi As Double
pi = 4 * Atn(1)
Print "pi is about " & Int(pi * 100) / 100
Print "a 45 degree slope is " & Int(Atn(1) * 180 / pi + 0.5) & " degrees"
```
```output
pi is about 3.14
a 45 degree slope is 45 degrees
```

#### See also
[[Cos]] · [[Sin]] · [[Tan]] · [[math]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/f"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/f"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference a, Abs to Atn" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-2: Reference B, Beep to ByVal

**Files:**
- Create: `documentation/wasbas-manual/en/ref/b.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference B**

File: `documentation/wasbas-manual/en/ref/b.md`
`````markdown
---
id: reference-b
title: Beep to ByVal
summary: The keywords and builtins from Beep to ByVal, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with B. Each entry gives the form, the
rules and an example.

## Beep {#ref-beep}

{{signatures Beep}}

Queues a short beep: a tone of 800 Hz that lasts 250 milliseconds. The program goes on at once and does not wait for
the tone to end.

#### Parameters
None.

#### Errors
None.

#### Remarks
- `Beep` does the same as `Sound 800, 250`. Use [[Sound]] for other pitches, lengths and waveforms. The chapter
  [[sound]] explains the tones.
- Queued tones play one after another, so several `Beep` statements in a row give several beeps.
- A browser starts sound only after a click or a key press inside the program. The first beeps of a run may stay
  silent for that reason.

#### Example
```basic
' Beep queues its tone, and the program goes on at once
Print "before the beep"
Beep
Print "after the beep"
```
```output
before the beep
after the beep
```

#### See also
[[Sound]] · [[PlaySound]] · [[sound]]

## Boolean {#ref-boolean}

*Type*

```syntax
Boolean
```

The type of a value that is either `True` or `False`. A new `Boolean` variable starts as `False`. When a `Boolean` is
used as a number, `False` is 0 and `True` is -1.

#### Remarks
- Comparisons such as `=`, `<>`, `<` and `>=` give a `Boolean`. So do `Is`, `IsNot` and `TypeOf … Is`.
- `Not`, `And`, `Or`, `Xor`, `Eqv` and `Imp` give a `Boolean` when both operands are `Boolean`. [[And]] shows the
  bit-by-bit form for whole numbers.
- `CInt(True)` is -1, `CDbl(False)` is 0, and `Str(True)` is the text "True". `Print` and `&` write the words True and
  False, without a leading space.
- A condition accepts a `Boolean` or a number. In a number, 0 is false and any other value is true. A `String` is a
  compile error ([[WB2106]]).
- WasBas has no `CBool` function. To get a `Boolean` from a number, compare it: `n <> 0` is `True` when `n` is not
  zero.

#### Example
```basic
' A Boolean holds True or False; as a number, False is 0 and True is -1
Dim ready As Boolean
Dim done As Boolean = True
Print "ready: " & ready
Print "done: " & done
Print "not ready: " & (Not ready)
Print "as a number: " & CInt(done)
Print "3 > 5 is " & (3 > 5)
```
```output
ready: False
done: True
not ready: True
as a number: -1
3 > 5 is False
```

#### See also
[[True]] · [[False]] · [[CInt]] · [[And]] · [[If]] · [[types]]

## ByRef {#ref-byref}

*Keyword*

```syntax
Sub *name*(ByRef *parameter* As *type*)
Function *name*(ByRef *parameter* As *type*) As *type*
```

Marks a parameter that lets the procedure change the caller's variable. WasBas implements `ByRef` as copy-in and
copy-out. When the call starts, the value of the argument is copied into the parameter. When the procedure ends, the
final value of the parameter is copied back into the argument.

#### Parameters
- *parameter* — the name of the parameter. The argument of the call must be a variable of exactly the parameter's
  type, and the procedure works on the parameter as on a local variable.

#### Errors
- Compile error [[WB2015]] when the argument's type is not the parameter's type, for example a `Double` variable passed
  to an `Integer` parameter.
- Warning [[WB3204]] when the same variable is passed twice, or when it is passed and also used inside the procedure.
  Copy-in and copy-out may then give a different result from QBasic.
- Compile error [[WB2218]] when a lambda inside the procedure uses a `ByRef` parameter.

#### Remarks
- A `TYPE` value passed `ByRef` is a true reference: the procedure works on the caller's record, and every change shows
  at once.
- Arrays are always passed by reference, with or without `ByRef`. A procedure that changes an array element changes it
  for the caller.
- Use `ByRef` when a procedure must change the caller's variables, for example to return two results at once. The
  chapter [[procedures]] shows more examples.
- `ByRef` is the default in QBasic. In WasBas, `ByVal` is the default, as in [[ByVal]].

#### Example
```basic
' ByRef lets a Sub change the caller's variables
Sub Swap(ByRef first As Integer, ByRef second As Integer)
    Dim temp As Integer
    temp = first
    first = second
    second = temp
End Sub
Dim x As Integer = 1
Dim y As Integer = 2
Swap x, y
Print "x: " & x & ", y: " & y
```
```output
x: 2, y: 1
```

Passing a `Double` to an `Integer` `ByRef` parameter does not compile, because the copy back needs the exact type:

```basic error=WB2015
' The ByRef parameter is an Integer, and the argument is a Double
Sub Bump(ByRef n As Integer)
    n += 1
End Sub
Dim total As Double = 1.5
Bump total
```

> [!QBASIC]
> QBasic passes arguments by reference unless the parameter is marked `ByVal`. WasBas and Visual Basic .NET do the
> opposite: they pass by value unless the parameter is marked `ByRef`.

#### See also
[[ByVal]] · [[Sub]] · [[Function]] · [[Optional]] · [[procedures]]

## ByVal {#ref-byval}

*Keyword*

```syntax
Sub *name*(ByVal *parameter* As *type*)
Function *name*(ByVal *parameter* As *type*) As *type*
```

Marks a parameter that receives a copy of the argument. `ByVal` is the default, so the word is optional. The procedure
can change its copy, but the caller's variable does not change.

#### Parameters
- *parameter* — the name of the parameter. The argument can be any expression of the parameter's type.

#### Errors
None.

#### Remarks
- A `TYPE` value passed `ByVal` is copied field by field, nested records and array fields included.
- A class object passed `ByVal` is copied as a reference. The procedure sees the same object, so changes to its fields
  show for the caller. Assigning a new object to the parameter does not change the caller's variable.
- An array is passed by reference even when it is passed `ByVal`. A change to an element shows for the caller.
- Lambda parameters are always `ByVal`. See [[lambdas]].

#### Example
```basic
' ByVal passes a copy: the Sub changes its own number, and the caller keeps the original
Sub AddTen(ByVal n As Integer)
    n += 10
    Print "inside: " & n
End Sub
Dim score As Integer = 5
AddTen score
Print "outside: " & score
```
```output
inside: 15
outside: 5
```

#### See also
[[ByRef]] · [[Sub]] · [[Function]] · [[procedures]] · [[types]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/f"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/f"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference b, Beep to ByVal" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-3: Reference C, Call to CType

**Files:**
- Create: `documentation/wasbas-manual/en/ref/c.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference C**

File: `documentation/wasbas-manual/en/ref/c.md`
`````markdown
---
id: reference-c
title: Call to CType
summary: The keywords and builtins from Call to CType, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with C. Each entry gives the form, the
rules and an example.

## Call {#ref-call}

*Statement*

```syntax
Call *name*[(*argument*, ...)]
Call *name* *argument*, ...
Call *object*.*name*(*argument*, ...)
```

Calls a `Sub` or a `Function` as a statement. `Call` is optional: `Greet "Ada"` does the same as `Call Greet("Ada")`.
The word makes the call easier to see in a program that also uses the name as a value.

#### Parameters
- *name* — the name of the `Sub` or `Function`. A name of a module or an object can precede it, with a dot.
- *argument* — the values for the parameters, in order or by name. With parentheses the arguments follow the name
  inside them; without parentheses they follow the name separated by commas.

#### Errors
- Compile error [[WB2001]] when *name* is not declared.
- Compile error [[WB2004]] when *name* is not a `Sub` or `Function`, for example a variable.
- Compile error [[WB2015]] when an argument does not have the type of a `ByRef` parameter.

#### Remarks
- A `Function` can be called as a statement. Its result is then thrown away, so a call such as `Twice(21)` on its own
  line is valid.
- Both `Call Greet("Linus", 2)` and `Call Greet "Linus", 2` are valid. The example shows the bare form.
- A `Call` cannot be used inside an expression. To use the result of a `Function`, call it inside the expression:
  `total = Twice(21)`.
- The chapter [[procedures]] explains `Sub` and `Function`.

#### Example
```basic
' Call runs a Sub; a Function can be called as a statement too
Sub Greet(who As String, Optional times As Integer = 1)
    Dim i As Integer
    For i = 1 To times
        Print "Hello, " & who
    Next
End Sub
Function Twice(x As Integer) As Integer
    Return x * 2
End Function
Call Greet("Ada")
Call Greet "Linus", 2
Twice(21)
Print "done"
```
```output
Hello, Ada
Hello, Linus
Hello, Linus
done
```

#### See also
[[Sub]] · [[Function]] · [[ByRef]] · [[procedures]]

## Camera {#ref-camera}

{{signatures Camera}}

Shows the world point *x*, *y* at the centre of the graphics screen. Every later drawing command uses the camera until
[[CameraOff]] turns it off. The camera can zoom in or out and turn the picture.

#### Parameters
- *x*, *y* — the world point that appears at the centre of the screen. Both are `Double` values in world units.
- *zoom* — the scale factor, a `Double` that defaults to 1. A zoom of 2 makes everything twice as large. It must be
  greater than 0.
- *angle* — the turn in degrees, a `Double` that defaults to 0. Positive angles turn the picture clockwise.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *zoom* is not a finite number greater than 0.

#### Remarks
- Calling `Camera` again replaces the camera. The new view starts at once.
- The camera changes where a drawing appears, not what it is. [[CameraOff]] puts the coordinates back to screen pixels.
- The chapter [[camera]] teaches the camera step by step.

#### Example
```basic graphics title="Camera on a world point"
' The camera shows world point 100, 60 at the centre, zoomed and turned
Screen 320, 180
Cls RGB(16, 24, 48)
Camera 100, 60, 2, 30
Rect 90, 50, 20, 20, RGB(255, 200, 0)
Circle 100, 60, 6, RGB(255, 255, 255)
CameraOff
Circle 20, 20, 6, RGB(0, 200, 120)
Flip
```

```basic runtime-error=5
' A zoom of 0 is not allowed: the camera needs a positive zoom
Screen 320, 180
Camera 0, 0, 0
Print "not reached"
```

#### See also
[[CameraOff]] · [[Screen]] · [[Rect]] · [[camera]]

## CameraOff {#ref-cameraoff}

{{signatures CameraOff}}

Turns the camera off. Coordinates are screen pixels again, with the top left corner of the graphics screen at 0, 0.

#### Parameters
None.

#### Errors
None. Calling `CameraOff` when no camera is on does nothing.

#### Remarks
- Drawing that happens after `CameraOff` is not moved, zoomed or turned.
- To draw a world in one place and a heads-up display on top of it, draw the world with the camera on, call
  `CameraOff`, and draw the display.

#### Example
```basic graphics title="Camera off again"
' A circle drawn under the camera is moved; the one after CameraOff stays put
Screen 320, 180
Cls RGB(16, 24, 48)
Camera 160, 90, 1, 0
Circle 160, 90, 20, RGB(255, 200, 0)
CameraOff
Circle 20, 20, 8, RGB(0, 200, 120)
Flip
```

#### See also
[[Camera]] · [[Screen]] · [[camera]]

## Case {#ref-case}

*Keyword*

```syntax
Select Case *subject*
    Case *value*[, *value* ...]
    Case *low* To *high*
    Case Is *comparison* *value*
    Case Else
End Select
```

Starts one branch of a [[Select]] `Case` block. `Case` lists the values, ranges or comparisons that a *subject* must
match for the branch to run. The first branch that matches runs, and the others are skipped.

#### Parameters
- *subject* — the value that the `Select Case` checks. It can be a number, a `String` or an enum value.
- *value* — a value that must be equal to the subject. A comma separates several values in one `Case`.
- *low*, *high* — a range that includes both ends, written with `To`.
- *comparison* — one of `=`, `<>`, `<`, `>`, `<=` or `>=`, with `Is` before it or without it. The branch runs when the
  comparison of the subject with *value* is true.
- `Case Else` — the branch that runs when no other branch matched.

#### Errors
- Compile error [[WB1028]] when `Case` stands outside a `Select Case` block.
- Compile error [[WB1017]] when a second `Case Else` follows the first, because `Case Else` must be the last branch.
- Compile error [[WB1010]] when `Is` is not followed by a comparison operator.

#### Remarks
- `Case` values are compared in the order in which they stand, and the first match wins. Put the most specific values
  first.
- Strings are compared by their UTF-16 code units, so the comparison is case-sensitive: `"Kiwi"` does not match
  `"kiwi"`.
- `Exit Select` leaves the `Select Case` block before the end.
- The chapter [[control-flow]] shows when `Select Case` is clearer than `If`.

#### Example
```basic
' Case lists values, ranges and comparisons; the first matching branch runs
Dim score As Integer
For score = 100 To 20 Step -40
    Select Case score
        Case 100
            Print "perfect"
        Case 65 To 99
            Print "good"
        Case Is >= 50, 30
            Print "pass"
        Case Else
            Print "try again"
    End Select
Next
Dim word As String = "kiwi"
Select Case word
    Case "apple", "pear"
        Print "pome fruit"
    Case Else
        Print "other fruit: " & word
End Select
```
```output
perfect
pass
try again
other fruit: kiwi
```

```basic error=WB1028
' Case belongs to a Select Case block, not to a plain program
Case 2
    Print "two"
```

#### See also
[[Select]] · [[If]] · [[Is]] · [[control-flow]]

## Catch {#ref-catch}

*Keyword*

```syntax
Try
    *statements*
Catch [*name* [As *type*]] [When *condition*]
    *statements*
Finally
    *statements*
End Try
```

Starts a clause of a [[Try]] block. The clause runs when an error or a [[Throw]] in the *statements* above it reaches
it, and when its type and its `When` condition fit the error. A `Try` block has any number of `Catch` clauses, and at
most one `Finally` clause, which must come last.

#### Parameters
- *name* — the variable that holds the error inside the clause. It is a new local variable of the clause.
- *type* — the class of errors that the clause takes. `Catch e` alone means `Catch e As Exception`, which takes every
  exception. A class such as [[RuntimeError]] takes only the errors of that class.
- *condition* — a `Boolean` expression after `When`. The clause runs only when the condition is `True`. The variable
  of the clause can be used in the condition, as in `When e.Number = 9`.
- A bare `Catch`, with no name and no type, takes every error.

#### Errors
- Compile error [[WB2401]] when *type* is not `Exception` or a class that derives from it.
- Compile error [[WB1031]] when a `Catch` follows the `Finally` clause.
- Compile error [[WB1013]] when a `Try` block has neither a `Catch` nor a `Finally` clause.
- Compile error [[WB2402]] when a `Throw` without a value stands outside a `Catch` clause.

#### Remarks
- The clauses are checked from the top down. The first clause whose type and `When` condition both fit runs, and the
  others are skipped.
- `Finally` runs after every way out of the block, including `Exit Try` and `Return`.
- An error that no clause takes continues to the next `Try` block outside, or ends the program.
- Inside a clause, `Throw` on its own raises the caught error again.
- The chapter [[exceptions]] explains the exception classes, and [[errors]] lists the runtime errors.

#### Example
```basic
' Catch clauses check the kind of error; When adds a condition
Dim values(2) As Integer
Dim index As Integer
For index = 0 To 3
    Try
        values(index) = 100 \ (index - 1)
        Print "value " & index & " is " & values(index)
    Catch e As RuntimeError When e.Number = 11
        Print "index " & index & ": division by zero"
    Catch e As RuntimeError
        Print "index " & index & ": error " & e.Number
    End Try
Next
```
```output
value 0 is -100
index 1: division by zero
value 2 is 100
index 3: error 9
```

#### See also
[[Try]] · [[Finally]] · [[Throw]] · [[exceptions]]

## CDbl {#ref-cdbl}

{{signatures CDbl}}

Converts *x* to a `Double`. An `Integer` and a `Single` are widened to a `Double` without loss, a `Long` keeps every
digit up to 2^53, and a `Boolean` becomes -1 for `True` and 0 for `False`.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- `/` always gives a `Double`, or a `Single` when both sides are `Single`, so `CDbl` is rarely needed before a division.
  Use it to store a whole number or a `Single` as a `Double` when the value must keep the `Double` type.
- A `Single` converted with `CDbl` keeps the rounding it had when it was a `Single`. See [[CSng]].
- No function converts a `String`. Use [[Val]] to read a number from text.

#### Example
```basic
' CDbl widens a number so that a division keeps its fraction
Dim count As Integer = 7
Print "half of " & count & " is " & CDbl(count) / 2
Print "CDbl(True) = " & CDbl(True)
```
```output
half of 7 is 3.5
CDbl(True) = -1
```

#### See also
[[CSng]] · [[CInt]] · [[CLng]] · [[Val]] · [[math]]

## Chr {#ref-chr}

{{signatures Chr}}

Returns the one-character string whose UTF-16 code unit is *code*. The alias `Chr$` does the same and makes the result
explicitly a `String`.

#### Parameters
- *code* — the code unit, an `Integer` from 0 to 65535.

#### Returns
A `String` of exactly one character.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *code* is outside 0 to 65535, including every negative value.

#### Remarks
- `Chr(65)` is "A". The codes 32 to 126 are the printable characters of the ASCII table, with the space first.
- A code in the surrogate range (55296 to 57343) gives a single half of a character pair. Such a string is not a
  complete character.
- Use [[String]] to repeat one character, as in `String(10, 42)` for ten stars.

#### Example
```basic
' Chr makes a character from its code; Chr$ is the same function
Print "Chr(65) = " & Chr(65)
Print "Asc of z: " & Asc("z")
Print "Chr$(72) & Chr$(105) = " & Chr$(72) & Chr$(105)
```
```output
Chr(65) = A
Asc of z: 122
Chr$(72) & Chr$(105) = Hi
```

```basic runtime-error=5
' Chr accepts codes from 0 to 65535 only
Dim code As Integer = 65535
Print "length: " & Len(Chr(code))
code += 1
Print Chr(code)
```
```output
length: 1
```

#### See also
[[Asc]] · [[String]] · [[strings]]

## CInt {#ref-cint}

{{signatures CInt}}

Converts *x* to an `Integer`. The fraction of a `Double` or `Single` is rounded to the nearest whole number, and a
halfway value goes to the even neighbour: `CInt(2.5)` is 2 and `CInt(3.5)` is 4.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`. An enum value is converted
  too, as its `Integer`.

#### Returns
An `Integer`. A `Boolean` gives -1 for `True` and 0 for `False`.

#### Errors
- Runtime error [[rt6]] (Overflow) when the value, after rounding half to even, does not fit in an `Integer`. For
  example 2147483647.5 rounds to 2147483648, which is too large, while 2147483647.25 gives 2147483647.

#### Remarks
- Rounding is half to even, which is how a `Double` is rounded when it is stored in an `Integer` variable. `CInt(2.4999)`
  is 2, and `CInt(-2.5)` is -2.
- Assigning a `Double` to an `Integer` variable without `CInt` also rounds, but it gives warning [[WB3101]]. Write
  `CInt` to show that the rounding is meant.
- To cut the fraction off instead of rounding, use [[Fix]] or [[Int]]: `CInt(Fix(x))` keeps the integer part.
- For a value that may not fit in an `Integer`, use [[CLng]], whose range is larger.

#### Example
```basic
' CInt rounds to the nearest whole number, and halves go to the even neighbour
Print "CInt(2.5) = " & CInt(2.5)
Print "CInt(3.5) = " & CInt(3.5)
Print "CInt(2.4999) = " & CInt(2.4999)
Print "CInt(-2.5) = " & CInt(-2.5)
Print "CInt(True) = " & CInt(True)
```
```output
CInt(2.5) = 2
CInt(3.5) = 4
CInt(2.4999) = 2
CInt(-2.5) = -2
CInt(True) = -1
```

```basic runtime-error=6
' CInt rounds 2147483647.5 up to 2147483648, which no Integer can hold
Dim big As Double = 2147483647.5
Print "converting"
Print CInt(big)
```
```output
converting
```

#### See also
[[CLng]] · [[CDbl]] · [[Fix]] · [[Int]] · [[CType]]

## Circle {#ref-circle}

{{signatures Circle}}

Draws a circle with its centre at *x*, *y* and radius *r*. With `filled` left out or `True`, the circle is filled with
*color*. With `filled` `False`, only its outline is drawn.

#### Parameters
- *x*, *y* — the centre of the circle, as `Double` values in pixels, or in world units while a [[Camera]] is on.
- *r* — the radius in pixels, a `Double`.
- *color* — the colour as an `Integer`, such as `RGB(255, 200, 0)`.
- *filled* — a `Boolean` that defaults to `True`.

#### Errors
None. A radius of 0 or less, or a centre that is not a finite number, draws nothing and raises no error.

#### Remarks
- Only the low 24 bits of *color* are used. Build the colour with [[RGB]], which keeps them in the right order.
- Until the program calls [[Flip]] for the first time, drawing shows at once. After that, a drawing reaches the screen
  only at the next `Flip`.
- For an ellipse with two different radii, use [[Ellipse]].
- The chapter [[drawing-commands]] lists every shape command.

#### Example
```basic graphics title="Filled and outlined circles"
' A filled circle, an outlined circle and a small circle inside the first one
Screen 320, 180
Cls RGB(16, 24, 48)
Circle 80, 90, 50, RGB(0, 180, 120)
Circle 240, 90, 50, RGB(255, 200, 0), False
Circle 240, 90, 25, RGB(200, 60, 200)
Flip
```

#### See also
[[Ellipse]] · [[Rect]] · [[Triangle]] · [[RGB]] · [[drawing-commands]]

## Class {#ref-class}

*Statement*

```syntax
[Public | Private] [MustInherit | NotInheritable] Class *name*[(Of *T*, ...)]
    [Inherits *base*]
    [Implements *interface*[, ...]]
    *members*
End Class
```

Declares a class: a reference type that groups fields, constructors, methods, properties, operators and constants. An
object is made with [[New]], and a variable holds a reference to it. Two variables can refer to the same object.

#### Parameters
- *name* — the name of the class. A `Class` may take type parameters after `Of`, as in `Class Pair(Of A, B)`.
- `Public`, `Private` — whether other modules can use the class. A class is `Private` unless it is declared `Public`.
- `MustInherit` — the class can only be a base for other classes; `New` on it is an error.
- `NotInheritable` — no other class can inherit from it.
- *base* — the class that this class extends, given by `Inherits`. It must come first in the body.
- *interface* — an interface that the class must implement, given by `Implements`.
- *members* — fields (declared with `Dim`), constructors (`Sub New`), methods (`Sub` and `Function`), properties and
  operators. `Shared` makes a member belong to the class instead of to each object.

#### Errors
- Compile error [[WB1019]] when a `Class` stands inside a `Sub`, a `Function` or a block.
- Compile error [[WB2201]] when a class inherits from itself, and [[WB2202]] when *base* is not a class.
- Compile error [[WB2204]] when the base class is `NotInheritable`.
- Compile error [[WB2205]] when `New` creates an object of a `MustInherit` class.
- Compile error [[WB2206]] when the class does not implement a member of an interface it implements.
- Compile error [[WB2207]] when a member is marked `Overrides` but no base class has a matching `Overridable` member.
- Compile error [[WB2208]] when a member hides an `Overridable` member of the base class and does not say `Overrides`.
- Compile error [[WB2210]] when `MyBase.New` is not the first statement of a constructor.
- Compile error [[WB2211]] when the base class has no constructor without parameters, and the subclass does not call
  `MyBase.New`.
- Runtime error [[rt91]] (Object variable not set) when a member is used through a variable that holds `Nothing`.

#### Remarks
- A new variable of a class type holds `Nothing` until it gets an object. `Dim memo As Note` alone gives `Nothing`.
- `Dim counter As New Counter(10)` declares the variable and creates the object in one statement.
- `Me` is the object that the code belongs to.
- `Inherits` and `Implements` must come before every member. Writing them after a member is a compile error
  ([[WB1031]]).
- Assignment copies the reference, not the object. Use [[TYPE]] when a value must be copied as a whole.
- The chapters [[classes]], [[inheritance]] and [[interfaces]] teach the class statement step by step.

#### Example
```basic
' A class groups a value with the code that works on it
Class Counter
    Private count As Integer
    Sub New(start As Integer)
        count = start
    End Sub
    Sub Tick()
        count += 1
    End Sub
    Function Value() As Integer
        Return count
    End Function
End Class
Dim clicks As New Counter(10)
clicks.Tick()
clicks.Tick()
Print "count: " & clicks.Value()
```
```output
count: 12
```

```basic runtime-error=91
' A class variable starts as Nothing; using a member of Nothing stops the program
Class Note
    Public Text As String
End Class
Dim memo As Note
Print "start"
Print memo.Text
```
```output
start
```

```basic error=WB1019
' A class belongs at the top level of the module, not inside a procedure
Sub Setup()
    Class Inner
    End Class
End Sub
```

#### See also
[[New]] · [[Me]] · [[Inherits]] · [[Implements]] · [[Interface]] · [[classes]]

## CLng {#ref-clng}

{{signatures CLng}}

Converts *x* to a `Long`, a 64-bit whole number. Like [[CInt]], it rounds the fraction half to even.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`. An enum value is converted
  too, as its `Integer`.

#### Returns
A `Long`. A `Boolean` gives -1 for `True` and 0 for `False`.

#### Errors
- Runtime error [[rt6]] (Overflow) when the value, after rounding, does not fit in a `Long`.

#### Remarks
- Use `CLng` for values that are larger than the `Integer` range, such as populations or byte counts.
- `CLng(1e10 + 0.5)` is 10000000000, because the halfway value goes to the even neighbour.
- A `Long` is wider than an `Integer`, so `CInt` of a `Long` may overflow where `CLng` does not.

#### Example
```basic
' CLng keeps values beyond the Integer range; the halfway value rounds to the even neighbour
Print "CLng(1e10 + 0.5) = " & CLng(1e10 + 0.5)
Print "CLng(-7.5) = " & CLng(-7.5)
Dim population As Long = 3000000000
Print "population / 2 = " & CLng(population / 2)
```
```output
CLng(1e10 + 0.5) = 10000000000
CLng(-7.5) = -8
population / 2 = 1500000000
```

#### See also
[[CInt]] · [[CDbl]] · [[Long]] · [[Int]] · [[CType]]

## Cls {#ref-cls}

{{signatures Cls}}

Clears a screen. Without an argument it clears the text console. With a colour it fills the graphics screen with that
colour, and it opens the graphics screen when that has not happened yet.

#### Parameters
- *color* — the colour to fill the graphics screen with, an `Integer` such as `RGB(16, 24, 48)`. Only the low 24 bits
  are used.

#### Errors
None.

#### Remarks
- Use `Cls` at the start of each frame of a game, before the drawing commands. The frame then starts with an empty
  screen.
- The graphics screen takes over from the text console as soon as the program opens it, as [[Screen]] does. The text
  console can be cleared at any time with a plain `Cls`.
- [[Color]] sets the text colours for the console. It does not change the graphics screen.

#### Example
```basic graphics title="Cls with a colour"
' Cls with a colour fills the graphics screen; the drawing then goes on top of it
Screen 320, 180
Cls RGB(0, 0, 64)
Rect 20, 20, 120, 60, RGB(0, 200, 0)
Flip
```

#### See also
[[Screen]] · [[Color]] · [[Flip]] · [[RGB]] · [[drawing]]

## Color {#ref-color}

{{signatures Color}}

Sets the colours of the text console: *fg* for the characters and *bg* for the background behind them. Later text uses
the new colours.

#### Parameters
- *fg* — the foreground colour, an `Integer` from 0 to 15. Left out or -1 keeps the current colour.
- *bg* — the background colour, an `Integer` from 0 to 15. Left out or -1 keeps the current colour.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fg* or *bg* is below -1 or above 15.

#### Remarks
- The console has sixteen colour numbers, 0 to 15. Each one is used for the foreground or the background.
- `Color` changes only the text console. Graphics are coloured with [[RGB]] values instead.

#### Example
```basic
' Color sets the foreground and background of the text console
Color 15, 1
Print "white on blue"
Color 7, 0
Print "back to the default"
```
```output
white on blue
back to the default
```

```basic runtime-error=5
' Colour numbers run from 0 to 15
Color 16, 0
Print "not reached"
```

#### See also
[[Cls]] · [[Locate]] · [[RGB]] · [[input-devices]]

## Const {#ref-const}

*Statement*

```syntax
Const *name* [As *type*] = *value* [, *name* [As *type*] = *value* ...]
```

Gives a name to a value that never changes. A constant can be declared at the top level or inside a `Sub`, a
`Function` or a block, and it is used like a variable that cannot be assigned.

#### Parameters
- *name* — the name of the constant. It can be used anywhere a value of its type can be used.
- *type* — the type of the constant. Without `As`, the type comes from the value.
- *value* — a constant expression: a literal, another constant, or an operator applied to those.

#### Errors
- Compile error [[WB2112]] when *value* is not a constant expression. A constant expression is built only from literals,
  other constants and operators on them, and from the built-in constants such as [[CRLF]]. A call to a builtin such as
  [[Millisecs]] or [[Len]] is not constant, so `Const Start = Millisecs()` gives WB2112.
- A variable named in the initializer is not visible there. The checker reports [[WB2001]] ("is not declared") at the
  name, not WB2112, so `Const Limit = n * 2` with a variable `n` fails with WB2001 and a warning that `n` is never
  used. Use a literal or another constant instead.
- Compile error [[WB2113]] when the value does not fit in the type given with `As`.
- Compile error [[WB2003]] when a program assigns a new value to the constant.
- Compile error [[WB2114]] when a constant expression divides by zero.

#### Remarks
- A `Public` constant at the top level of a module can be used by other modules. A constant inside a procedure is local
  to it.
- `True`, `False`, [[CRLF]], [[LF]], [[TAB]] and [[QUOTE]] are constants that WasBas supplies.
- The chapter [[variables]] explains constants next to variables.

#### Example
```basic
' Const names a value that stays the same
Const Lives = 3
Const Title As String = "Galaxy"
Const Bonus = Lives * 100
Print Title & ": " & Lives & " lives, bonus " & Bonus
```
```output
Galaxy: 3 lives, bonus 300
```

```basic error=WB2112
' A constant needs a value that is known when the program is compiled; a call to a builtin is not
Const Start = Millisecs()
Print "start: " & Start
```

#### See also
[[Dim]] · [[Enum]] · [[CRLF]] · [[variables]]

## Continue {#ref-continue}

*Statement*

```syntax
Continue For
Continue Do
Continue While
```

Skips the rest of the body of the innermost loop of that kind and starts its next pass. `Continue For` moves the counter
on to its next value. `Continue Do` and `Continue While` test the condition again.

#### Parameters
- `For` — the innermost `For` or `For Each` loop.
- `Do` — the innermost `Do … Loop`, with or without a condition.
- `While` — the innermost [[While]] loop.

#### Errors
- Compile error [[WB1021]] when the matching loop does not surround the statement.
- Compile error [[WB1010]] when the word after `Continue` is not `For`, `Do` or `While`.

#### Remarks
- In a `For` loop, the counter moves on to its next value before the next pass, as it does after the body ends.
- In a `Do` or `While` loop, the condition is tested again straight away. A variable that the loop changes must change
  before the `Continue`, or the loop may repeat forever. Put the step first, as the example does.
- `Continue For` inside a `Do` loop that stands inside a `For` loop leaves the `Do` loop at once and goes on with the
  next value of the `For`. The word after `Continue` picks the loop, not the nesting.
- [[Exit]] leaves a loop instead of skipping a pass.
- The chapter [[loops]] shows `Continue` in use.

#### Example
```basic
' Continue For skips the multiples of 3; Continue Do skips the even numbers
Dim n As Integer
For n = 1 To 10
    If n Mod 3 = 0 Then Continue For
    Print n;
Next
Print
Dim k As Integer
Dim odd As Integer
Do While k < 7
    k += 1
    If k Mod 2 = 0 Then Continue Do
    odd += 1
Loop
Print "odd numbers up to 7: " & odd
```
```output
 1 2 4 5 7 8 10
odd numbers up to 7: 4
```

```basic error=WB1021
' Continue For needs a For loop; this one stands inside a Do loop
Dim n As Integer
Do While n < 3
    n += 1
    Continue For
Loop
```

#### See also
[[Exit]] · [[For]] · [[Do]] · [[While]] · [[loops]]

## Cos {#ref-cos}

{{signatures Cos}}

Returns the cosine of *x*, an angle in radians. The result lies between -1 and 1.

#### Parameters
- *x* — the angle in radians, a `Double`. An `Integer` or `Long` is converted to `Double` first.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- The angle is in radians, not degrees. A half turn is π, which is about 3.14159. [[Atn]] shows how to get π.
- `Cos(0)` is 1, and `Cos` of π is close to -1 but not exactly -1, because π itself is stored with a rounding error.
- The cosine of an angle and the sine of the same angle, [[Sin]], give the coordinates of a point on the circle of
  radius 1.
- The chapter [[math]] covers the trigonometric functions.

#### Example
```basic
' Cos takes radians; Cos(0) is 1, and Cos of pi is close to -1
Print "cos(0) = " & Cos(0)
Dim pi As Double
pi = 4 * Atn(1)
Print "cos(pi) rounded = " & Int(Cos(pi) + 0.5)
```
```output
cos(0) = 1
cos(pi) rounded = -1
```

#### See also
[[Sin]] · [[Tan]] · [[Atn]] · [[math]]

## CreateImage {#ref-createimage}

{{signatures CreateImage}}

Creates a new transparent image of *w* by *h* pixels and returns its handle, a whole number that the other image
commands use. A transparent image shows nothing until its pixels are set.

#### Parameters
- *w* — the width in pixels, an `Integer` from 1 to 2048.
- *h* — the height in pixels, an `Integer` from 1 to 2048.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *w* or *h* is outside 1 to 2048.
- Runtime error [[rt7]] (Out of memory) when the program already holds 1024 images. Free the images that it no longer
  needs with [[FreeImage]].

#### Remarks
- Set the pixels with [[SetPixel]] and read them with [[GetPixel]]. A pixel that was never set is transparent, and
  `GetPixel` reports it as -1.
- [[LoadImage]] loads a picture from the project's assets folder, and returns a handle in the same way.
- A handle is not reused after [[FreeImage]]. Each new image gets a new number.
- The chapter [[images]] builds pictures pixel by pixel.

#### Example
```basic
' CreateImage makes a transparent image; ImageWidth and ImageHeight measure it
Dim sprite As Integer
sprite = CreateImage(32, 16)
Print "width: " & ImageWidth(sprite) & ", height: " & ImageHeight(sprite)
Print "pixel 0, 0 is transparent: " & (GetPixel(sprite, 0, 0) = -1)
FreeImage sprite
```
```output
width: 32, height: 16
pixel 0, 0 is transparent: True
```

```basic runtime-error=5
' An image needs at least one pixel in each direction
Print CreateImage(0, 10)
```

#### See also
[[FreeImage]] · [[LoadImage]] · [[SetPixel]] · [[GetPixel]] · [[images]]

## CRLF {#ref-crlf}

{{signatures CRLF}}

A constant string of two characters: a carriage return followed by a line feed, the pair of characters that many text
formats use to end a line.

#### Parameters
None. `CRLF` is a constant, so it has no parentheses.

#### Errors
None.

#### Remarks
- `Len(CRLF)` is 2. The first character has code 13, and the second, [[LF]], has code 10.
- Join it with text when a text file or a message needs the two-character line end: `"first" & CRLF & "second"`.
- The built-in constants [[TAB]] and [[QUOTE]] are used in the same way.

#### Example
```basic
' CRLF is a carriage return followed by a line feed
Print "length: " & Len(CRLF)
Print "codes: " & Asc(CRLF) & " and " & Asc(Right(CRLF, 1))
```
```output
length: 2
codes: 13 and 10
```

#### See also
[[LF]] · [[TAB]] · [[QUOTE]] · [[Chr]] · [[strings]]

## CSng {#ref-csng}

{{signatures CSng}}

Converts *x* to a `Single`, a 32-bit floating-point number. The value is rounded to the precision of a `Single`, about
seven significant digits.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`. An enum value is converted
  too, as its `Integer`.

#### Returns
A `Single`.

#### Errors
None.

#### Remarks
- A `Single` takes half the memory of a `Double`, but its precision is lower. Above 16777216 it cannot store every whole
  number: `CSng(16777217)` is 16777216.
- `CDbl(CSng(0.1))` is not exactly 0.1, because 0.1 has no exact binary form and the `Single` rounds it again.
- Use [[CDbl]] to go back to a `Double`. It keeps the value the `Single` holds.

#### Example
```basic
' CSng keeps about seven digits; the rounding shows in the comparison
Print "CSng(0.1) = " & CSng(0.1)
Print "CSng(16777217) = " & CSng(16777217)
Print "CDbl(CSng(0.1)) = 0.1 is " & (CDbl(CSng(0.1)) = 0.1)
```
```output
CSng(0.1) = 0.1
CSng(16777217) = 16777216
CDbl(CSng(0.1)) = 0.1 is False
```

#### See also
[[CDbl]] · [[CInt]] · [[CLng]] · [[types]]

## CType {#ref-ctype}

*Keyword*

```syntax
CType(*expression*, *type*)
```

Converts a value to *type* or checks that a class reference is of that class. For numbers it does the same as the
`C` conversion functions. For classes it checks the object at run time, as [[DirectCast]] does.

#### Parameters
- *expression* — the value to convert. Numbers, `Boolean` values, enum values and class references can be converted.
- *type* — the type to convert to: a numeric type, an enum, or a class or interface.

#### Returns
A value of *type*.

#### Errors
- Compile error [[WB2132]] when the conversion is not allowed, for example from a `String` to an `Integer`. Use
  [[Val]] to read a number from text.
- Runtime error [[rt13]] (Type mismatch) when *type* is a class and the object is not of that class.

#### Remarks
- Converting to a numeric type rounds in the same way as [[CInt]], [[CLng]], [[CSng]] and [[CDbl]]: `CType(3.7, Integer)`
  is 4, and `CType(True, Integer)` is -1.
- Converting an `Integer` to an enum takes the number as it is. `CType(9, Light)` gives an enum value that matches no
  member, and the program does not check it.
- `Nothing` stays `Nothing` when converted to a class.
- `CType` can be followed by a member, as in `CType(shape, Circle).Radius`.
- [[TryCast]] gives `Nothing` instead of an error when the class does not match, and it does not convert numbers.

#### Example
```basic
' CType converts numbers, Booleans and enum values
Enum Light
    Red
    Yellow
    Green = 10
End Enum
Dim lamp As Light = CType(10, Light)
Print "lamp is green: " & (lamp = Light.Green)
Print "as a number: " & CType(lamp, Integer)
Print "CType(3.7, Integer) = " & CType(3.7, Integer)
Print "CType(True, Integer) = " & CType(True, Integer)
```
```output
lamp is green: True
as a number: 10
CType(3.7, Integer) = 4
CType(True, Integer) = -1
```

```basic error=WB2132
' CType does not read numbers from text; Val does that
Dim text As String = "42"
Print CType(text, Integer)
```

> [!QBASIC]
> QBasic has no `CType`. Its conversion functions are `CINT`, `CLNG`, `CSNG` and `CDBL`, which WasBas also has. `CType`
> comes from Visual Basic .NET, where it also converts to and from enum values and classes.

#### See also
[[DirectCast]] · [[TryCast]] · [[CInt]] · [[enums-operators]] · [[inheritance]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/f"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/f"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference c, Call to CType" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-4: Reference D, Data to DrawText

**Files:**
- Create: `documentation/wasbas-manual/en/ref/d.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference D**

File: `documentation/wasbas-manual/en/ref/d.md`
`````markdown
---
id: reference-d
title: Data to DrawText
summary: The keywords and builtins from Data to DrawText, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with D. Each entry gives the form, the
rules and an example.

## Data {#ref-data}

*Statement*

```syntax
Data *item* [, *item* ...]
```

Lists constant numbers and strings for [[Read]]. The items of all `Data` statements form one list, in the order in
which the statements stand in the program.

#### Parameters
- *item* — a number, with an optional `+` or `-` sign, or a string in double quotes, as in `"apple"`. Every other item
  is a compile error.

#### Errors
- Compile error [[WB1010]] when an item is neither a number nor a string, for example a name or an expression such as
  `1 + 2`.
- Runtime error [[rt4]] (Out of DATA) when [[Read]] needs an item after the last one in the list.
- Runtime error [[rt13]] (Type mismatch) when [[Read]] takes a string item into a numeric variable.

#### Remarks
- A `Data` statement can stand anywhere in the module, before or after the code that reads it.
- [[Read]] takes the items in order, and each `Read` continues after the last item it took. [[Restore]] moves back to
  the first item, or to the first item after a label.
- A number is stored as a `Double` and converted when it is read. Reading it into an `Integer` variable converts it;
  reading it into a `String` variable gives the text as it was written in the `Data` statement.
- Only constants can be listed. To keep values that a program computes, store them in an array.
- The chapter [[data]] teaches `Data`, `Read` and `Restore` in context.

#### Example
```basic
' Read takes the DATA items in order and adds up the prices
Dim fruit As String
Dim price As Double
Dim total As Double
Dim i As Integer
For i = 1 To 3
    Read fruit, price
    Print fruit & ": " & price
    total += price
Next
Print "total: " & total
Data "apple", 0.5, "pear", 0.75, "plum", 1.25
```
```output
apple: 0.5
pear: 0.75
plum: 1.25
total: 2.5
```

```basic runtime-error=4
' Read past the last DATA item raises error 4
Dim n As Integer
Read n
Print "first: " & n
Read n
Data 7
```
```output
first: 7
```

#### See also
[[Read]] · [[Restore]] · [[Dim]] · [[data]]

## DeltaTime {#ref-deltatime}

{{signatures DeltaTime}}

Returns the time in seconds that the last frame took. A frame ends at each [[Flip]], so `DeltaTime` is the time between
the last two `Flip` calls. Multiply a speed in units per second by it to move an object the right distance in each
frame.

#### Parameters
None.

#### Returns
A `Double` in seconds.

#### Errors
None.

#### Remarks
- Before the first `Flip`, `DeltaTime` is 1/60 second, about 0.0167.
- A frame that takes longer than a quarter of a second counts as a quarter of a second. A long pause, such as a hidden
  browser tab, therefore does not make the next frame jump far.
- A run without a display, such as the handbook's checks, counts every frame as exactly 1/60 second.
- [[FixedStep]] is the better tool for physics that must update in fixed steps, because it does not depend on the
  frame rate.
- [[Millisecs]] gives the time since the program started, when the program needs a clock instead of a frame time.

#### Example
```basic
' DeltaTime before the first Flip is one frame, 1/60 second
Print "frame time in ms: " & Int(DeltaTime() * 1000 + 0.5)
```
```output
frame time in ms: 17
```

```basic graphics frames=60 title="A ball moving at 120 pixels a second"
' The ball moves 120 pixels in each second, however many frames pass
Screen 320, 180
Dim x As Double = 20
Dim frame As Integer
For frame = 1 To 60
    x += 120 * DeltaTime()
    Cls RGB(16, 24, 48)
    Circle x, 90, 8, RGB(255, 200, 0)
    Flip
Next
```

#### See also
[[Flip]] · [[FixedStep]] · [[SetFPS]] · [[Millisecs]] · [[moving-pictures]]

## Dim {#ref-dim}

*Statement*

```syntax
Dim [Shared] *name* [(*bounds*)] [As *type* [= *value*]] [, ...]
Dim *name* = *value*
Static *name* [(*bounds*)] [As *type* [= *value*]]
```

Declares variables and arrays. A variable is declared before its first use, as [[Option]] `Explicit` requires by
default. `Static` declares a local variable that keeps its value between calls.

#### Parameters
- *name* — the name of the variable or array. Names are not case-sensitive.
- *bounds* — the size of an array: `(10)` gives the indexes 0 to 10, `(1 To 3)` gives 1 to 3, and `(2, 3)` gives two
  dimensions. An empty pair `()` declares a dynamic array with no elements yet, which [[ReDim]] sets.
- *type* — the type of the variable. `As New` followed by a class name and arguments creates an object at once.
- *value* — the starting value. Without `As`, the type comes from the value. A `Static` value must be a constant.

#### Errors
- Compile error [[WB2009]] when a name has neither `As` nor an initializer, because WasBas cannot tell its type.
- Compile error [[WB2002]] when a name is declared twice in the same scope.
- Compile error [[WB2016]] when `Static` stands outside a `Sub` or `Function`.
- Compile error [[WB2001]] when a program uses a name that was never declared.

#### Remarks
- `Dim a, b As Integer` gives both names the type `Integer`. A name without `As` takes the type of the next `As` in the
  same statement.
- A new variable starts as 0, as `False`, as the empty string, or as [[Nothing]] for a class. An array's elements start
  the same way.
- A `Dim` at the top level of a module declares a global. Every `Sub` and `Function` can use it. [[Shared]] makes the same
  thing explicit.
- A `Dim` inside a `Sub`, a `Function` or a block such as `If` or `For` declares a local. The local starts fresh each
  time the `Dim` runs. A local may hide a global, but a second local of the same name in the same scope is an error.
- `Static` inside a procedure gives the local a value that is kept from one call to the next. The first call starts it,
  and later calls continue from the last value.
- The chapter [[variables]] teaches `Dim` with examples, and [[arrays]] covers the array forms.

#### Example
```basic
' Dim declares variables, with or without a type and a start value
Dim count As Integer
Dim a, b As Integer
Dim ratio As Double = 0.5
Dim label = "items"
Dim names(2) As String
count = 3
a = 4
b = a * count
names(0) = "Ada"
Print label & ": " & count & ", " & b & ", " & ratio
Print "names(0) = " & names(0) & ", names(2) empty: " & (names(2) = "")
```
```output
items: 3, 12, 0.5
names(0) = Ada, names(2) empty: True
```

```basic
' Static keeps its value between calls; a plain Dim starts again each time
Sub Tick()
    Static calls As Integer
    Dim fresh As Integer
    calls += 1
    fresh += 1
    Print "calls: " & calls & ", fresh: " & fresh
End Sub
Tick
Tick
```
```output
calls: 1, fresh: 1
calls: 2, fresh: 1
```

```basic error=WB2009
' A Dim needs a type or a start value
Dim total
Print total
```

#### See also
[[ReDim]] · [[Erase]] · [[Const]] · [[Static]] · [[Shared]] · [[variables]]

## DirectCast {#ref-directcast}

*Keyword*

```syntax
DirectCast(*expression*, *type*)
```

Converts a value to *type* and checks at run time that the object really is of that class or interface. `DirectCast`
keeps the object and gives it the type, so that its members can be used.

#### Parameters
- *expression* — the object to convert. `Nothing` is also accepted and stays `Nothing`. An `Integer` can be converted to
  an enum type.
- *type* — the class, the interface or the enum type to convert to.

#### Returns
The object as a value of *type*.

#### Errors
- Compile error [[WB2132]] when the conversion can never succeed, for example between two classes that are not related
  by inheritance, or to a numeric type from a different type.
- Runtime error [[rt13]] (Type mismatch) when the object is not an instance of *type*, for example when a `Pear` object
  is converted to `Apple`.

#### Remarks
- Converting to a base class always works, because every subclass object is also an instance of its base class. Only a
  conversion to a subclass can fail.
- Use [[TryCast]] when a mismatch is expected and the program should continue. It gives `Nothing` in that case.
- Use [[TypeOf]] … [[Is]] when the program only needs to know the class of an object.
- [[CType]] does the same check for classes, and also converts numbers and enum values.
- The chapter [[inheritance]] shows the class hierarchy that these conversions follow.

#### Example
```basic
' DirectCast gives an Apple reference back its real class
Class Fruit
End Class
Class Apple
    Inherits Fruit
End Class
Class Pear
    Inherits Fruit
End Class
Dim basket As Fruit = New Apple()
Dim crate As Apple = DirectCast(basket, Apple)
Print "crate holds an apple: " & (crate Is basket)
```
```output
crate holds an apple: True
```

```basic runtime-error=13
' A Pear is a Fruit, but it is not an Apple, so the conversion stops the program
Class Fruit
End Class
Class Apple
    Inherits Fruit
End Class
Class Pear
    Inherits Fruit
End Class
Dim basket As Fruit = New Pear()
Print "converting"
Dim crate As Apple = DirectCast(basket, Apple)
Print "not reached"
```
```output
converting
```

#### See also
[[TryCast]] · [[CType]] · [[TypeOf]] · [[Is]] · [[inheritance]] · [[interfaces]]

## Do … Loop {#ref-do}

*Statement*

```syntax
Do [{While | Until} *condition*]
    *statements*
Loop

Do
    *statements*
Loop [{While | Until} *condition*]
```

Repeats *statements* until the loop is left. A condition can stand after `Do`, which tests it before each pass, or after
`Loop`, which tests it after each pass. Without a condition, the loop repeats until an [[Exit]] `Do` or an [[End]]
statement, or a jump, leaves it.

#### Parameters
- *condition* — a `Boolean` or numeric expression. `While` repeats the body while the condition is true, and `Until`
  repeats it until the condition becomes true.

#### Errors
- Compile error [[WB1016]] when a condition stands both after `Do` and after `Loop`.
- Compile error [[WB1013]] when a `Do` has no matching `Loop`.
- Compile error [[WB1020]] when `Exit Do` stands outside a `Do` loop.
- Compile error [[WB1021]] when `Continue Do` stands outside a `Do` loop.

#### Remarks
- A condition after `Do` can be tested before the first pass, so the body may not run at all. A condition after `Loop`
  is tested after each pass, so the body runs at least once.
- `Do While` and `Do Until` are the same loop with the test reversed. `Do While x` runs while `x` is true, and
  `Do Until x` runs until `x` is true.
- A `Do` loop without a condition is an endless loop. It ends when `Exit Do` runs, and the chapter [[loops]] shows the
  usual pattern.
- [[Continue]] `Do` skips the rest of the body and tests the condition again.
- `While … Wend` is the older loop with a condition before each pass. [[While]] describes it.
- The chapter [[loops]] compares the forms, with the table of the right loop for each job.

#### Example
```basic
' Do While tests before each pass; Loop Until tests after it
Dim n As Integer = 1
Do While n < 4
    Print n;
    n += 1
Loop
Print
Dim tries As Integer
Do
    tries += 1
Loop Until tries >= 3
Print "tries: " & tries
Dim square As Integer
Do
    square += 1
    If square * square > 50 Then Exit Do
Loop
Print "first square above 50 is " & square * square
```
```output
 1 2 3
tries: 3
first square above 50 is 64
```

#### See also
[[Exit]] · [[Continue]] · [[While]] · [[Until]] · [[Loop]] · [[loops]]

## Double {#ref-double}

*Type*

```syntax
Double
```

The type of a 64-bit floating-point number. It is the default type of a number with a decimal point, and it holds
fractions, such as 0.5 or 3.14159.

#### Remarks
- A literal with a decimal point, such as 2.5, is a `Double`. A whole number literal is an `Integer`, or a `Long` when it
  is too large for an `Integer`.
- `/` always gives a `Double`, or a `Single` when both sides are `Single`. `^` gives a `Double` too.
- Arithmetic uses the wider of the two types: an `Integer` with a `Double` gives a `Double`.
- A `Double` converts to a whole number with [[CInt]] or [[CLng]], which round. [[Int]] rounds down and [[Fix]] cuts off
  the fraction.
- A `Double` holds about 15 to 16 significant digits. Values such as 0.1 have no exact binary form, so a sum of them can
  differ from the expected value by a tiny amount.
- A new `Double` variable starts as 0.

> [!QBASIC]
> QBasic marks a double-precision variable with the suffix `#`, as in `price# = 2.5`. WasBas writes `As Double` instead,
> as Visual Basic .NET does.

#### Example
```basic
' Double stores fractions; / always gives a Double, and \ cuts off the fraction
Dim price As Double = 2.5
Dim share As Double
share = 7 / 2
Print "price: " & price
Print "7 / 2 = " & share
Print "7 \ 2 = " & 7 \ 2
```
```output
price: 2.5
7 / 2 = 3.5
7 \ 2 = 3
```

#### See also
[[Single]] · [[Integer]] · [[CDbl]] · [[CInt]] · [[types]]

## DrawImage {#ref-drawimage}

{{signatures DrawImage}}

Draws the whole image *img* with its top left corner at *x*, *y*. The image keeps its transparent pixels, so the
background shows through them.

#### Parameters
- *img* — the handle of the image, from [[CreateImage]] or [[LoadImage]].
- *x*, *y* — the top left corner in pixels, as `Double` values. They are world units while a [[Camera]] is on.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *img* is not the handle of a live image.

#### Remarks
- `DrawImage` always draws the whole image. To draw one frame of a sheet of frames, use [[DrawSprite]].
- Like every drawing command, `DrawImage` paints the frame that is being drawn. The picture reaches the screen with
  the next [[Flip]], as described there.
- To turn or scale an image, use [[DrawSprite]], which takes an angle and a scale.
- The chapter [[images]] covers images, and [[drawing-commands]] lists the other drawing commands.

#### Example
```basic graphics title="DrawImage draws a whole image"
' A small checked image, drawn at the top left of the screen
Screen 320, 180
Cls RGB(16, 32, 64)
Dim tile As Integer
Dim x As Integer
Dim y As Integer
tile = CreateImage(8, 8)
For x = 0 To 7
    For y = 0 To 7
        If (x + y) Mod 2 = 0 Then
            SetPixel tile, x, y, RGB(255, 200, 0)
        Else
            SetPixel tile, x, y, RGB(200, 60, 200)
        End If
    Next
Next
DrawImage tile, 20, 20
Flip
```

```basic runtime-error=5
' DrawImage needs the handle of an image that is still in use
DrawImage 99, 0, 0
Print "not reached"
```

#### See also
[[DrawSprite]] · [[CreateImage]] · [[LoadImage]] · [[SetPixel]] · [[images]]

## DrawSprite {#ref-drawsprite}

{{signatures DrawSprite}}

Draws one frame of the image *img*, centred on *x*, *y*. The frame can be turned by *angle* degrees and scaled by
*scale*. An image with no frames set by [[SetFrames]] has one frame, numbered 0.

#### Parameters
- *img* — the handle of the image, from [[CreateImage]] or [[LoadImage]].
- *x*, *y* — the centre of the frame, as `Double` values.
- *angle* — the turn in degrees, a `Double` that defaults to 0. Positive angles turn the frame clockwise.
- *scale* — the size factor, a `Double` that defaults to 1. A scale of 2 makes the frame twice as large.
- *frame* — the number of the frame, an `Integer` that defaults to 0. The frames are numbered from 0, row by row.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *img* is not the handle of a live image, or when *frame* is below 0
  or not less than the number of frames.

#### Remarks
- [[SetFrames]] cuts an image into frames of the same size. `DrawSprite` then draws one of them, which is how a sheet of
  animation frames is used.
- The centre of the frame is at *x*, *y*, so the frame is drawn half its width to the left and half its height above.
- [[DrawImage]] draws the whole image at a corner, without a turn or a scale.
- The chapter [[images]] shows sprite sheets and frames.

#### Example
```basic graphics title="DrawSprite turns and scales a tile"
' The same checked tile drawn once plain and once turned and scaled
Screen 320, 180
Cls RGB(16, 32, 64)
Dim tile As Integer
Dim x As Integer
Dim y As Integer
tile = CreateImage(8, 8)
For x = 0 To 7
    For y = 0 To 7
        If (x + y) Mod 2 = 0 Then
            SetPixel tile, x, y, RGB(255, 200, 0)
        Else
            SetPixel tile, x, y, RGB(200, 60, 200)
        End If
    Next
Next
DrawSprite tile, 60, 90
DrawSprite tile, 200, 90, 45, 4
Flip
```

```basic runtime-error=5
' An image without SetFrames has only frame 0
Dim tile As Integer
tile = CreateImage(8, 8)
DrawSprite tile, 20, 20, 0, 1, 1
Print "not reached"
```

#### See also
[[DrawImage]] · [[SetFrames]] · [[CreateImage]] · [[LoadImage]] · [[images]]

## DrawText {#ref-drawtext}

{{signatures DrawText}}

Draws the string *text* with its top left corner at *x*, *y*. The text is drawn at the size set by [[TextSize]], which
is 16 pixels when the program does not set it.

#### Parameters
- *x*, *y* — the top left corner in pixels, as `Double` values.
- *text* — the string to draw. It can be any text, including the result of `&`.
- *color* — the colour of the letters, an `Integer` that defaults to 16777215, which is white (`&HFFFFFF`).

#### Errors
None.

#### Remarks
- Build the colour with [[RGB]], as for the shapes.
- To write numbers, join them to text with `&`, as in `DrawText 4, 4, "Score " & score`.
- The chapter [[text-graphics]] covers text on the graphics screen.

#### Example
```basic graphics title="Text in two sizes"
' Two lines of text, the second one drawn larger
Screen 320, 180
Cls RGB(20, 20, 30)
DrawText 20, 20, "Hello, WasBas", RGB(255, 255, 255)
TextSize 32
DrawText 20, 60, "Bigger", RGB(255, 200, 0)
Flip
```

#### See also
[[TextSize]] · [[RGB]] · [[Print]] · [[text-graphics]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/f"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/f"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference d, Data to DrawText" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-5: Reference E, Ellipse to Exp

**Files:**
- Create: `documentation/wasbas-manual/en/ref/e.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference E**

File: `documentation/wasbas-manual/en/ref/e.md`
`````markdown
---
id: reference-e
title: Ellipse to Exp
summary: The builtin Ellipse, the keywords, builtins and the Exception class from Else to Exp, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with E, and the prelude class `Exception`.
Each entry gives the form, the rules and an example. Where a keyword belongs to a larger statement, its entry explains
its place there and points to the main entry.

## Ellipse {#ref-ellipse}

{{signatures Ellipse}}

Draws an ellipse with its centre at *x*, *y* and the radii *rx* (across) and *ry* (up and down). With `filled` left out or
`True`, the ellipse is filled with *color*. With `filled` `False`, only its outline is drawn.

#### Parameters
- *x*, *y* — the centre of the ellipse, as `Double` values in pixels, or in world units while a [[Camera]] is on.
- *rx*, *ry* — the horizontal and the vertical radius in pixels, as `Double` values. Equal radii give a circle.
- *color* — the colour as an `Integer`, such as `RGB(255, 200, 0)`.
- *filled* — a `Boolean` that defaults to `True`.

#### Errors
None. A radius of 0 or less on either axis, or a centre that is not a finite number, draws nothing and raises no error.

#### Remarks
- Only the low 24 bits of *color* are used. Build the colour with [[RGB]], which keeps them in the right order.
- [[Circle]] is the same command for an ellipse with equal radii.
- Until the program calls [[Flip]] for the first time, drawing shows at once. After that, a drawing reaches the screen
  only at the next `Flip`.
- The chapter [[drawing-commands]] lists every shape command.

#### Example
```basic graphics frames=1 title="Filled and outlined ellipses"
' A filled ellipse, an outlined one, and a small circle as an ellipse with equal radii
Screen 320, 180
Cls RGB(16, 24, 48)
Ellipse 80, 90, 60, 30, RGB(0, 180, 120)
Ellipse 240, 90, 60, 30, RGB(255, 200, 0), False
Ellipse 160, 90, 12, 12, RGB(200, 60, 200)
Flip
```

#### See also
[[Circle]] · [[Triangle]] · [[Rect]] · [[RGB]] · [[drawing-commands]]

## Else {#ref-else}

*Keyword*

```syntax
If *condition* Then
    *statements*
Else
    *else statements*
End If

If *condition* Then *statements* [Else *else statements*]
```

Starts the branch of an `If` statement that runs when no condition before it was `True`. In a block `If`, the `Else`
branch runs when the `If` condition and every `ElseIf` condition are `False`. In a single-line `If`, the words after
`Else` on the same line form the branch that runs when the condition is `False`.

#### Remarks
- A block `If` has at most one `Else`, and it comes after every `ElseIf` clause. An `ElseIf` after `Else`, or a second
  `Else`, is compile error WB1018.
- A single-line `If` has an `Else` part and no `ElseIf`. The statements of both parts must be allowed in a single-line
  `If`; a `For`, `Do`, `While` or `Select` there is compile error WB1027.
- An `Else` that does not belong to an open `If` is compile error WB1014. The block `If` is described in
  [[control-flow]].

#### Example
```basic
' Else runs when the condition is False; the single-line form has one too
Dim n As Integer
For n = 1 To 3
    If n Mod 2 = 0 Then
        Print n & " is even"
    Else
        Print n & " is odd"
    End If
Next
Dim flag As Boolean = (n > 3)
If flag Then Print "done" Else Print "not done"
```
```output
1 is odd
2 is even
3 is odd
done
```

#### Errors
- Compile error WB1018 when an `ElseIf` follows `Else`, or when a second `Else` appears in the same `If`.
- Compile error WB1014 when `Else` stands outside an `If`.
- Compile error WB1027 when a single-line `If` holds a statement that needs a block.

#### See also
[[If]] · [[ElseIf]] · [[End]] · [[control-flow]]

## ElseIf {#ref-elseif}

*Keyword*

```syntax
If *condition* Then
    *statements*
ElseIf *condition* Then
    *statements*
[ElseIf *condition* Then
    *statements*]
[Else
    *else statements*]
End If
```

Adds a test to a block `If`. The conditions are tested in order, from the `If` down to the last `ElseIf`, and only the
first one that is `True` runs its statements. The rest are skipped, and so is the `Else` branch.

#### Remarks
- An `ElseIf` condition is tested only when every condition before it was `False`, so it may rely on those tests having
  failed.
- Any number of `ElseIf` clauses may follow the `If`. They must come before the `Else`.
- A single-line `If` has no `ElseIf`. Write a block `If` when you need one.
- An `ElseIf` after an `Else` is compile error WB1018.

#### Example
```basic
' ElseIf tests the next condition only when the ones before it were False
Dim score As Integer
For score = 95 To 55 Step -20
    If score >= 90 Then
        Print score & ": A"
    ElseIf score >= 80 Then
        Print score & ": B"
    ElseIf score >= 70 Then
        Print score & ": C"
    Else
        Print score & ": below C"
    End If
Next
```
```output
95: A
75: C
55: below C
```

#### Errors
- Compile error WB1018 when an `ElseIf` follows an `Else`.
- Compile error WB1014 when `ElseIf` stands outside an `If`.

#### See also
[[If]] · [[Else]] · [[End]] · [[control-flow]]

## End {#ref-end}

*Statement*

```syntax
End [*exit code*]
End {If | Select | Sub | Function | Type | Class | Interface | Enum | Property | Operator | Try | Get | Set}
```

On its own, `End` stops the program at once. With an *exit code* it stops the program and gives that code to the host.
Followed by one of the block words, `End` closes the block that the word names: `End If`, `End Select`, `End Sub`,
`End Function`, `End Type`, `End Class`, `End Interface`, `End Enum`, `End Property`, `End Operator`, `End Try`, and
the accessor blocks `End Get` and `End Set`.

#### Parameters
- *exit code* — an expression that gives the exit code of the program. `End 3` stops the program with exit code 3.

#### Errors
- `End With`, `End Using`, `End SyncLock`, `End Structure`, `End Module` and `End Namespace` are not supported in
  this version of WasBas; each is compile error WB4001.
- A block closed with the wrong word, or not closed at all, is compile error WB1013 or WB1014.

#### Remarks
- The statements after an `End` that runs are not executed. The output printed before the `End` stays as it is.
- `End` cannot be caught by a `Try` statement, like the run limits, stack overflow (error 28) and out of memory
  (error 7). See [[exceptions]].
- `Stop` pauses the debugger, and it does nothing in a normal run. It does not end the program.

#### Example
```basic
' End stops the program; the lines after it never run
Dim n As Integer
For n = 1 To 10
    If n = 4 Then End
    Print n;
Next
Print "not reached"
```
```output
 1 2 3
```

#### See also
[[If]] · [[Select]] · [[Stop]] · [[exceptions]]

## Enum {#ref-enum}

*Statement*

```syntax
[Public] Enum *name*
    *member* [= *value*]
    ...
End Enum
```

Declares an enumeration: a named type whose values are a list of named Integer constants. Each member is written
`*name*.*member*`, as in `Level.High`.

#### Parameters
- *name* — the name of the new type.
- *member* — a name for one value of the type.
- *value* — an Integer constant that gives the number of the member.

#### Remarks
- The first member is 0 unless it has a value. Each member without a value is one more than the member before it, so a
  member that follows `Medium = 5` is 6.
- A member value must be an Integer constant; any other value is compile error WB2215.
- An enum is a type of its own. A variable declared `As Level` accepts only `Level` values. Its default is the number 0,
  even when no member has that value.
- Enum values compare with `=`, `<>`, `<`, `>`, `<=` and `>=`, and `Select Case` works on them.
- Conversions are explicit: `CInt` gives the number of a value, and `CType` turns a number back into the type without
  checking it. `Print` and `&` show the number.
- `Public Enum` makes the type visible to other modules, as in [[modules]].

#### Example
```basic
' An enum names related Integer constants and is a type of its own
Enum Level
    Low
    Medium = 5
    High
End Enum
Dim lamp As Level = Level.Medium
Print "Medium is " & CInt(lamp)
Print "High is " & CInt(Level.High)
Print "Medium < High: " & (lamp < Level.High)
Dim spare As Level
Print "unset is " & CInt(spare)
```
```output
Medium is 5
High is 6
Medium < High: True
unset is 0
```

#### See also
[[Else]] · [[Integer]] · [[CInt]] · [[enums-operators]]

## Eqv {#ref-eqv}

*Operator*

```syntax
*left* Eqv *right*
```

Gives the logical equivalence of two values. On `Boolean` values the result is `True` when both sides are equal, and
`False` when they differ. On whole numbers the operator works bit by bit: a bit of the result is 1 where the two bits
are equal.

#### Remarks
- `a Eqv b` is the same as `Not (a Xor b)`.
- `Eqv` has a lower precedence than `Xor` and a higher one than `Imp`, so `a Xor b Eqv c` means `(a Xor b) Eqv c`. Use
  parentheses when you are not sure. The full table is in [[operators]].
- Both sides must be `Boolean`, or both whole numbers, which may have different widths. A `Boolean` with a number is
  compile error WB2102.

#### Example
```basic
' Eqv is True where both sides agree; on numbers it works bit by bit
Dim a As Integer = 12
Dim b As Integer = 10
Print a Eqv b
Print (3 > 2) Eqv (5 > 9)
Print True Eqv True
```
```output
-7
False
True
```

#### See also
[[Xor]] · [[Imp]] · [[Not]] · [[operators]]

## Erase {#ref-erase}

*Statement*

```syntax
Erase *array* [, *array* ...]
```

Resets one or more arrays. A dynamic array becomes empty, and a fixed-size array is cleared.

#### Parameters
- *array* — the name of an array variable. Several names are separated by commas.

#### Errors
- Compile error WB2107 when a name is not an array.

#### Remarks
- A dynamic array, declared with `Dim a() As Integer` and sized with `ReDim`, is released. Its upper bound becomes -1, so
  `UBound` gives -1 until the next `ReDim`.
- A fixed-size array, declared with `Dim a(2) As Integer`, keeps its bounds. Every element becomes 0, `False` or the
  empty string.
- After `Erase`, a `ReDim` of a dynamic array allocates it again, with every element set to its default value.
- The arrays themselves are described in [[arrays]].

#### Example
```basic
' Erase empties a dynamic array and clears a fixed one
Dim dyn() As Integer
ReDim dyn(2)
dyn(1) = 5
Dim fixed(2) As Integer
fixed(1) = 7
Erase dyn, fixed
Print "dynamic upper bound: " & UBound(dyn)
Print "fixed element: " & fixed(1)
ReDim dyn(2)
Print "after ReDim: " & dyn(1) & " " & UBound(dyn)
```
```output
dynamic upper bound: -1
fixed element: 0
after ReDim: 0 2
```

#### See also
[[ReDim]] · [[LBound]] · [[UBound]] · [[arrays]]

## Exception {#cls-exception}

*Class*

```syntax
New Exception()
New Exception(*message* As String)
```

The base class of every exception. `Throw` raises an object of this class or of a class that inherits from it, and a
`Try` statement catches it by its type. `Exception` is part of the prelude, so a program can use it without an `Import`.

`Exception` has one property, `Message`, which gives the text of the exception. A program makes its own exception classes
by inheriting from `Exception` and passing a text to `MyBase.New`.

#### Remarks
- `RuntimeError` is a subclass of `Exception`. Runtime errors caught by a `Try` statement are `RuntimeError` objects.
- In a `Catch` clause, the `Err` object gives the number and the description of the caught exception. An exception that
  is not a `RuntimeError` gives the number 1000 (Unhandled exception). The chapter [[exceptions]] explains the rules.
- The class has the members `New` and `Message`, described below.

#### Errors
- Compile error WB2401 when `Throw` gets a value whose class does not inherit from `Exception`.
- Compile error WB2402 when `Throw` has no value outside a `Catch` clause.

#### Example
```basic
' Exception carries a message; Throw raises it and Catch receives it
Class BadInput
    Inherits Exception
    Sub New(reason As String)
        MyBase.New("bad input: " & reason)
    End Sub
End Class
Sub Check(value As Integer)
    If value < 0 Then Throw New BadInput("negative")
    Print "ok " & value
End Sub
Try
    Check(5)
    Check(-1)
    Print "not printed"
Catch e As Exception
    Print "caught: " & e.Message
End Try
Dim plain As New Exception()
Print "plain: " & plain.Message
```
```output
ok 5
caught: bad input: negative
plain: Exception
```

#### See also
[[Throw]] · [[Try]] · [[Catch]] · [[RuntimeError]] · [[exceptions]]

### Exception.New {#cls-exception-new}

Creates an exception. The constructor takes an optional text, which becomes the `Message`.

#### Parameters
- *message* — the text of the exception. Without it, the text is `Exception`.

#### Returns
A new `Exception` object.

#### Remarks
- A subclass sets its text by calling `MyBase.New(message)` as the first statement of its own constructor. Compile error
  WB2210 reports a call that stands anywhere else.
- A subclass whose base class has no constructor without parameters must call `MyBase.New` with arguments; otherwise it
  gets compile error WB2211.

#### Example
```basic
' The constructor takes an optional message
Dim plain As New Exception()
Dim named As New Exception("disk full")
Print plain.Message
Print named.Message
```
```output
Exception
disk full
```

#### See also
[[Exception]] · [[Exception.Message|Exception.Message]] · [[Throw]]

### Exception.Message {#cls-exception-message}

A read-only property that gives the text of the exception.

#### Returns
A `String`.

#### Remarks
- The property has no setter. The text is given when the exception is created, through `New`.
- The property is overridable. A subclass replaces it with `Overrides ReadOnly Property Message As String` and a
  `Get` block. Reading `Message` through a variable of the base type then gives the new text, as the example shows.

#### Example
```basic
' A subclass replaces Message; the Catch clause sees the new text
Class OutOfFuel
    Inherits Exception
    Public Level As Integer
    Sub New(lvl As Integer)
        MyBase.New("fuel")
        Level = lvl
    End Sub
    Overrides ReadOnly Property Message As String
        Get
            Return "out of fuel at level " & Level
        End Get
    End Property
End Class
Dim boxed As Exception = New OutOfFuel(3)
Print boxed.Message
```
```output
out of fuel at level 3
```

#### See also
[[Exception]] · [[Exception.New|Exception.New]] · [[exceptions]]

## Exit {#ref-exit}

*Statement*

```syntax
Exit {For | Do | While | Sub | Function | Select | Try}
```

Leaves the innermost block of the named kind at once. The program continues after the end of that block.

#### Remarks
- `Exit For` leaves the innermost `For` or `For Each` loop, and `Exit Do` and `Exit While` leave their loops.
  Each of them continues after the matching `Next`, `Loop` or `Wend`. See [[loops]].
- `Exit Sub` returns from a `Sub`. `Exit Function` returns from a `Function` with the value assigned to the function's
  name so far. See [[procedures]].
- `Exit Select` leaves a `Select Case` block. See [[control-flow]].
- `Exit Try` leaves the `Try` block and runs its `Finally` clause, if there is one. See [[exceptions]].
- The block may be several levels out. An `Exit For` inside a `Do` loop inside a `For` loop leaves the `For` loop.
- An `Exit` cannot leave a `Finally` clause; the compiler reports WB2404 for it.

#### Errors
- Compile error WB1020 when no block of the named kind surrounds the statement. The message names the kind, as in
  "'Exit For' is not inside a For block".
- Compile error WB1010 when the word after `Exit` is not one of the seven kinds.
- Compile error WB2404 when an `Exit` would leave a `Finally` clause.

#### Example
```basic
' Exit Function leaves early with the value assigned so far
Function FirstDivisor(n As Integer) As Integer
    FirstDivisor = n
    Dim d As Integer
    For d = 2 To n - 1
        If n Mod d = 0 Then
            FirstDivisor = d
            Exit Function
        End If
    Next
End Function
Print "smallest divisor of 91: " & FirstDivisor(91)
Print "smallest divisor of 13: " & FirstDivisor(13)
```
```output
smallest divisor of 91: 7
smallest divisor of 13: 13
```

#### See also
[[Continue]] · [[For]] · [[Do]] · [[While]] · [[Return]] · [[WB1020]]

## Exp {#ref-exp}

{{signatures Exp}}

Returns *e* (about 2.71828) raised to the power *x*. `Exp` is the inverse of `Log`, up to rounding.

#### Parameters
- *x* — the exponent, a `Double`. An `Integer` or `Single` argument is converted to `Double`.

#### Returns
A `Double`.

#### Errors
None. A very large *x* gives `Inf`, which `Print` writes as `Inf`.

#### Remarks
- `Exp(0)` is 1, and `Exp(x)` grows quickly with *x*.
- The result is a floating-point value. Compare results with a tolerance rather than with `=`, or round them with `CInt`
  first.

#### Example
```basic
' Exp(0) is 1; the natural logarithm undoes Exp
Print "Exp(0) = " & Exp(0)
Print "Log(Exp(2)) rounds to " & CInt(Log(Exp(2)))
Print "Exp(10) is above 22000: " & (Exp(10) > 22000)
```
```output
Exp(0) = 1
Log(Exp(2)) rounds to 2
Exp(10) is above 22000: True
```

#### See also
[[Log]] · [[Sqr]] · [[math]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/f"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference e, Ellipse to Exp" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-6: Reference F, False to Function

**Files:**
- Modify (full rewrite): `documentation/wasbas-manual/en/ref/f.md`
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write the new version of Reference F**

File: `documentation/wasbas-manual/en/ref/f.md`
`````markdown
---
id: reference-f
title: False to Function
summary: The keywords and builtins from False to Function, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with F. Each entry gives the form, the
rules and an example.

## False {#ref-false}

*Keyword*

```syntax
False
```

The `Boolean` value for "no". Every comparison that does not hold gives `False`, and every new `Boolean` variable
starts as `False`.

#### Remarks
- Converted to a number, `False` is 0 and `True` is -1. In a condition, 0 counts as false and any other number as
  true.
- `Print` and the `&` operator write `False` as the word False, without a leading space.
- `Not False` is `True`.

#### Example
```basic
' A comparison gives True or False; as a number False is 0
Dim done As Boolean
Print "a new Boolean starts as " & done
done = 3 > 5
Print "3 > 5 is " & done
Print "as a number:"; CInt(False)
Print "Not False is " & (Not False)
```
```output
a new Boolean starts as False
3 > 5 is False
as a number: 0
Not False is True
```

> [!QBASIC]
> QBasic has no `Boolean` type and no `False` keyword; its programs often declare `CONST FALSE = 0`. WasBas keeps
> the QBasic numbers: converted to a number, `False` is 0 and `True` is -1, as in Visual Basic.

#### See also
[[True]] · [[Not]] · [[Boolean]] · [[CInt]]

## Finally {#ref-finally}

*Keyword*

```syntax
Try
    *statements*
[*catch clauses*]
Finally
    *final statements*
End Try
```

Starts the last clause of a `Try` block. The *final statements* run on every way out of the block: after the
*statements* finish, after a `Catch` clause has handled an error, and when `Exit`, `Continue`, `Return` or an
unhandled error leaves the block early.

#### Parameters
- *statements* — the code that may fail.
- *catch clauses* — zero or more `Catch` clauses that handle errors.
- *final statements* — code that must run in every case, such as putting back a setting that the *statements*
  changed.

#### Errors
- A `Try` block needs at least one `Catch` clause or a `Finally` clause; without both it is compile error WB1013.
- `Finally` must be the last clause. A `Catch` after it is compile error WB1031.
- `Return`, and an `Exit` or `Continue` that would leave the *final statements*, are compile error WB2404.

#### Remarks
- When no `Catch` clause of the block handles an error, the *final statements* run first. Then the error continues
  to the next `Try` outside, or ends the program.
- `Exit Try` in the *statements* or in a `Catch` clause jumps to `Finally`.
- A `Try` block may have a `Finally` clause and no `Catch` clause at all. Use this form for cleanup that must happen
  while the error itself is handled further out.

#### Example
```basic
' Finally runs whether the division works or fails
Dim divisor As Integer
For divisor = 2 To 0 Step -2
    Try
        Print "12 \ " & divisor & " = " & (12 \ divisor)
    Catch e As RuntimeError
        Print "error " & e.Number & ": " & e.Message
    Finally
        Print "done with " & divisor
    End Try
Next
```
```output
12 \ 2 = 6
done with 2
error 11: Division by zero
done with 0
```

> [!QBASIC]
> QBasic has no `Try` statement. `Try`, `Catch` and `Finally` work as in Visual Basic .NET.

#### See also
[[Try]] · [[Catch]] · [[Throw]]

## Fix {#ref-fix}

{{signatures Fix}}

Removes the fractional part of a number, so the result moves toward zero: `Fix(2.7)` is 2 and `Fix(-2.7)` is -2.

#### Parameters
- *x* — the number to cut.

#### Returns
A number of the same type as *x*. `Fix(2.7)` is the `Double` value 2, and `Fix(7)` is the `Integer` 7.

#### Errors
None.

#### Remarks
- For positive numbers `Fix` and `Int` agree. For negative numbers `Fix` moves toward zero and `Int` moves down:
  `Fix(-2.7)` is -2, `Int(-2.7)` is -3.
- To store the result in an `Integer` variable, convert it with `CInt(Fix(x))`. Assigning a `Double` to an
  `Integer` directly rounds to the nearest whole number and gives warning WB3101.

#### Example
```basic
' Fix drops the fraction; Int rounds down
Print "Fix(3.7) = " & Fix(3.7)
Print "Fix(-3.7) = " & Fix(-3.7)
Print "Int(-3.7) = " & Int(-3.7)
```
```output
Fix(3.7) = 3
Fix(-3.7) = -3
Int(-3.7) = -4
```

> [!QBASIC]
> `FIX` in QBasic and `Fix` in Visual Basic behave the same way.

#### See also
[[Int]] · [[CInt]] · [[Abs]]

## FixedStep {#ref-fixedstep}

{{signatures FixedStep}}

Returns `True` while enough frame time is saved up for one more update of *step* seconds, and uses up that time.
Placed in a `Do While FixedStep(step) … Loop`, it runs a game's updates at a fixed rate, however fast or slow the
display is.

#### Parameters
- *step* — the length of one update in seconds, such as `1 / 60`.

#### Returns
A `Boolean`.

#### Errors
Runtime error 5 (Illegal function call) when *step* is 0, negative or not a finite number.

#### Remarks
- WasBas keeps an account of frame time. Each [[Flip]] adds the time the frame took, and each call that returns
  `True` takes *step* seconds out. The account never holds more than 0.25 seconds, so after a long pause, such as a
  hidden browser tab, the game does not race through hundreds of updates.
- Before the first `Flip` the account is empty, so a game's first frame runs no update.
- On a fast display the loop runs in only some frames, on a slow one several times per frame. Either way the game
  moves at the same speed.
- A run without a display, such as the handbook's checks, counts every frame as exactly 1/60 second.

#### Example
```basic
' Thirty frames, with updates at 120 steps per second
Dim frame As Integer
Dim updates As Integer
For frame = 1 To 30
    Do While FixedStep(1 / 120)
        updates += 1
    Loop
    Flip
Next
Print "updates: " & updates
```
```output
updates: 58
```

Each frame saves 1/60 second, enough for two steps of 1/120 second. The first frame has nothing saved yet, so only the
29 frames after it run two updates each. On a real display the count follows the time that really passed.

#### See also
[[Flip]] · [[DeltaTime]] · [[SetFPS]] · [[Millisecs]]

## Flip {#ref-flip}

{{signatures Flip}}

Shows the frame drawn so far and waits until it is time for the next one.

#### Errors
None.

#### Remarks
- Drawing commands paint a frame that nobody sees yet. `Flip` puts that frame on the screen, then waits for the
  display's next refresh, or longer when `SetFPS` limits the frame rate.
- A game loop calls `Flip` once per pass, after the whole frame is drawn: clear the screen, draw everything, `Flip`.
- Until a program calls `Flip` for the first time, WasBas shows its drawing without one, so a still picture needs no
  `Flip`. Once a program has called `Flip`, the screen changes only at `Flip`.
- Each `Flip` adds the frame's duration to the time that `DeltaTime` and [[FixedStep]] read. A run without a
  display, such as the handbook's checks, counts every frame as 1/60 second.

#### Example
```basic graphics frames=30 title="A growing circle"
' Each pass draws one frame, and Flip shows it
Screen 320, 180
Dim frame As Integer
For frame = 1 To 30
    Cls RGB(16, 24, 48)
    Circle 160, 90, frame * 2, RGB(255, 200, 0)
    Flip
Next
```

The picture shows frame 30, the last one.

> [!QBASIC]
> QBasic has no `Flip`. Smooth animation there needs a second screen page and `PCOPY`; in WasBas, `Flip` does that
> work.

#### See also
[[FixedStep]] · [[Cls]] · [[SetFPS]] · [[DeltaTime]]

## For … Next {#ref-for}

*Statement*

```syntax
For *counter* = *start* To *end* [Step *step*]
    *statements*
Next [*counter*]

For Each *item* [As *type*] In *source*
    *statements*
Next [*item*]
```

Repeats statements with a counter that runs through a range of numbers. As `For Each`, it repeats them once for every
element of an array or a collection.

#### Parameters
- *counter* — a numeric variable, declared before the loop. It cannot be an array element or a field, and `For`
  cannot declare it.
- *start*, *end* — the first value and the limit, converted to the type of *counter*.
- *step* — the amount added after each pass, 1 when omitted. It may be negative, and with a `Single` or `Double`
  counter it may be fractional.
- *item* — the element variable of `For Each`. Without `As`, a name that is not declared yet becomes a new variable
  of the element type, which exists only inside the loop.
- *type* — the type of a new *item* variable. Each element is converted to it.
- *source* — an array of any rank, an array literal such as `{1, 2, 3}`, a `List`, or a class or TYPE with an
  `Integer` `Count` and a Default `Item` property.

#### Errors
- Compile error WB2115 when *counter* is not a numeric variable.
- Compile error WB1015 when the name after `Next` differs from the counter.
- Compile error WB2129 when `For Each` gets a *source* it cannot walk.
- Compile error WB1027 when a `For` loop starts inside a single-line `If`.
- With `Option Checked`, a counter that overflows its type raises runtime error 6 (Overflow).

#### Remarks
- *start*, *end* and *step* are evaluated once, before the first pass. Changing a variable used in them does not
  change the loop.
- The counter is tested before every pass. With a step of 0 or more the loop runs while *counter* is at most *end*;
  with a negative step, while it is at least *end*. A loop whose *start* is already past *end* runs zero times.
- After the loop ends on its own, the counter holds the first value that failed the test. After `Exit For`, it keeps
  its current value.
- The step is added to whatever the counter holds at `Next`, so assigning to the counter inside the body changes the
  passes that follow.
- `Step 0` never moves the counter: the loop runs forever unless *start* is past *end*.
- `Exit For` leaves the innermost `For` or `For Each` loop, and `Continue For` goes on with its next value.
- `For Each` walks arrays in storage order, row by row. For a collection it reads `Count` once, before the first
  pass.

#### Example
```basic
' For counts with a number; For Each visits the items of an array
Dim i As Integer
For i = 10 To 0 Step -5
    Print i;
Next i
Print
Dim planets() As String = {"Mercury", "Venus", "Earth"}
For Each planet In planets
    Print planet & " has " & Len(planet) & " letters"
Next
```
```output
 10 5 0
Mercury has 7 letters
Venus has 5 letters
Earth has 5 letters
```

> [!QBASIC]
> - QBasic's `NEXT j, i` closes two loops at once; WasBas needs one `Next` per `For`.
> - Visual Basic .NET can declare the counter in the loop, as in `For i As Integer = 1 To 10`. In WasBas, declare it
>   with `Dim` first. `For Each` does accept `As`.
> - As in QBasic, the end value and the step are evaluated only once.

#### See also
[[loops|Chapter 7: Repeating things]] · [[Do]] · [[While]] · [[Exit]] · [[Continue]]

## FreeImage {#ref-freeimage}

{{signatures FreeImage}}

Frees an image and the memory it uses. Its handle becomes invalid.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image: 0, a number that was never
returned, or an image that is already freed. Every later use of a freed handle raises the same error.

#### Remarks
- A program can hold at most 1024 images at the same time. Creating one more raises runtime error 7 (Out of memory).
  Free the images you no longer need, for example the images of a finished level.
- WasBas does not reuse handle numbers. Every new image gets the next number, even after `FreeImage`.
- All images are freed when the program ends.

#### Example
```basic
' Each pass makes a scratch image, measures it and frees it again
Dim n As Integer
Dim img As Integer
For n = 1 To 3
    img = CreateImage(16 * n, 16)
    Print "image"; img; " is"; ImageWidth(img); " pixels wide"
    FreeImage img
Next
```
```output
image 1 is 16 pixels wide
image 2 is 32 pixels wide
image 3 is 48 pixels wide
```

#### See also
[[FreeSound]] · [[CreateImage]] · [[LoadImage]] · [[ImageWidth]]

## FreeSound {#ref-freesound}

{{signatures FreeSound}}

Stops every voice of a sound and frees it. Its handle becomes invalid.

#### Parameters
- *snd* — a handle that `LoadSound` returned.

#### Errors
Runtime error 5 (Illegal function call) when *snd* is not the handle of a live sound: 0, a number that was never
returned, or a sound that is already freed.

#### Remarks
- Freeing a sound that is playing stops it at once.
- Tones queued with `Sound` and `Beep` are not loaded sounds and need no `FreeSound`.
- Free the sound effects that the program no longer needs, for example when a level with its own sounds ends.

#### Example
```basic no-run
' Play an effect, give it a second to sound, then free it
Dim splash As Integer = LoadSound("assets/splash.wav")
PlaySound splash
Sleep 1000
FreeSound splash
Print "splash freed"
```

The program needs a sound file `assets/splash.wav` in its project, so the handbook does not run it. `FreeSound`
stops the sound, which is why the program waits a second before it frees it.

#### See also
[[FreeImage]] · [[LoadSound]] · [[PlaySound]] · [[StopSound]]

## Function {#ref-function}

*Statement*

```syntax
[{Public | Private}] Function *name*[(Of *T*, ...)]([*parameter*, ...]) As *type*
    *statements*
End Function
```

Declares a procedure that computes a value and returns it to the caller.

#### Parameters
- *name* — the name of the function. Inside the body, the bare name also stands for the result: assigning to it sets
  the value the function returns.
- *T* — the type parameters of a generic function.
- *parameter* — `[Optional] [ByVal | ByRef] name[()] As type [= default]`. Parameters are `ByVal` unless marked
  `ByRef`, and an `Optional` parameter needs a constant default.
- *type* — the type of the result.

#### Returns
The value given to `Return`, or the last value assigned to the function's name. Without either, the default value of
*type*: 0, the empty string, `False` or `Nothing`.

#### Errors
- Compile error WB2009 when `As` *type* is missing.
- Compile error WB1023 when a `Return` inside the function has no value.
- Warning WB3003 when a path through the body can end without a result.
- Runtime error 28 (Out of stack space) when a function calls itself too deeply.

#### Remarks
- Call a function inside an expression, with parentheses: `y = Square(4)`. Arguments match the parameters by
  position or by name, as in `Area(width:=3, height:=4)`.
- `Return` *value* ends the function at once with that value. `Exit Function` ends it with the value assigned so far.
- A function can stand anywhere in the file, and it runs only when it is called. It may call itself.
- Several functions may share a name when their parameter types differ. WasBas picks the right one when it compiles
  the call.
- In a module other than the main file, `Public Function` makes the function visible to other modules. Inside a
  `Class` or `TYPE`, a function is a method.
- `Function(x) x * 2`, with no name, is a lambda: a function written inside an expression.

#### Example
```basic
' Two functions: one returns with Return, one assigns to its name
Function Square(n As Integer) As Integer
    Return n * n
End Function

Function Average(a As Double, b As Double) As Double
    Average = (a + b) / 2
End Function

Dim i As Integer
For i = 1 To 4
    Print Square(i);
Next
Print
Print "average: " & Average(3, 4)
```
```output
 1 4 9 16
average: 3.5
```

> [!QBASIC]
> QBasic marks the result type of a `FUNCTION` with a suffix, as in `FUNCTION Half! (x!)`, and has no `Return` with
> a value; a function there assigns to its own name, which WasBas accepts too. `As` *type* and `Return` *value* work
> as in Visual Basic .NET.

#### See also
[[Sub]] · [[Return]] · [[Exit]] · [[Optional]] · [[ByRef]]
`````

- [ ] **Step 2: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 3: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 4: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference f, False to Function" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-7: Reference G, GetPixel to GoTo

**Files:**
- Create: `documentation/wasbas-manual/en/ref/g.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference G**

File: `documentation/wasbas-manual/en/ref/g.md`
`````markdown
---
id: reference-g
title: GetPixel to GoTo
summary: The builtin GetPixel and the statements GoSub and GoTo, with their forms, rules and examples.
---

This part of the reference covers every builtin and statement whose name starts with G. Each entry gives the form, the
rules and an example.

## GetPixel {#ref-getpixel}

{{signatures GetPixel}}

Returns the colour of one pixel of an image. The colour has the form `&HRRGGBB`, the same form that `RGB` returns.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.
- *x*, *y* — the position of the pixel, counted from 0 at the top left of the image.

#### Returns
An `Integer`: the colour of the pixel, or -1 when the pixel is transparent or lies outside the image.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image.

#### Remarks
- A pixel that was never painted is transparent, so `GetPixel` gives -1 for it. `CreateImage` makes a transparent image.
- Coordinates outside the image give -1 and do not raise an error. Only a bad handle raises runtime error 5.
- `SetPixel` writes a pixel, and `GetPixel` reads it back. Use the two together to inspect or edit an image pixel by pixel.
- The images themselves are described in [[images]].

#### Example
```basic
' Make a 2 by 2 image, paint one pixel, and read the pixels back
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 1, 0, RGB(255, 0, 0)
Print "painted: " & GetPixel(img, 1, 0)
Print "empty: " & GetPixel(img, 0, 0)
Print "outside: " & GetPixel(img, 5, 5)
FreeImage img
```
```output
painted: 16711680
empty: -1
outside: -1
```

#### See also
[[SetPixel]] · [[CreateImage]] · [[LoadImage]] · [[ImageWidth]] · [[RGB]] · [[images]]

## GoSub {#ref-gosub}

*Statement*

```syntax
GoSub *label*
    ...
*label*:
    ...
Return
```

The classic BASIC subroutine call: it jumps to a label and continues after the `GoSub` when a `Return` is reached. It
is not supported in this version of WasBas.

#### Errors
- Compile error WB4001 (feature not supported) at every `GoSub`. The rest of the statement is skipped.

#### Remarks
- Write the subroutine as a `Sub` or a `Function` instead. A `Sub` has a name, its own variables and parameters, and it
  can be called from any place in the program. See [[procedures]].
- `Return` ends a `Sub` where it stands, so the `Sub` takes the place of the subroutine. See [[Return]].
- `On ... GoSub` and `On ... GoTo` are not supported in this version either; each is compile error WB4001.

#### Example
```basic error=WB4001
' GoSub is not supported in this version; the subroutine must be a Sub
GoSub Show
Show:
Print "shown"
```

Write the same work as a `Sub`, and call it by its name:

```basic
' A Sub holds the work that the subroutine used to do
Sub Show()
    Print "shown"
End Sub
Show
```
```output
shown
```

#### See also
[[GoTo]] · [[Sub]] · [[Return]] · [[WB4001]] · [[procedures]]

## GoTo {#ref-goto}

*Statement*

```syntax
GoTo *label*

*label*:
GoTo *label*
```

Continues the program at a label. A label is a name followed by a colon at the start of a line, such as `Again:`, or a
line number at the start of a line, such as `20 Print "done"`.

#### Parameters
- *label* — the name or the line number of the label. The name is not case-sensitive.

#### Errors
- Compile error WB2007 when no label of that name stands in the procedure, or in the top-level code, where the `GoTo`
  is. A label of another procedure does not count.
- Compile error WB2008 when a label is defined twice in the same procedure.
- Compile error WB2403 when the `GoTo` jumps into or out of a `Try`, `Catch` or `Finally` block.

#### Remarks
- A label belongs to one procedure or to the top-level code. A `GoTo` can jump forward or backward inside that part.
- A statement that follows an unconditional `GoTo` cannot be reached until the next label. The compiler reports it with
  warning WB3002.
- `Restore` also takes a label, which marks a place in the `Data` lines. See [[data]].
- Loops and `Select Case` say the same things more clearly. Use `GoTo` for programs that are built around jumps, and
  keep it out of new code where a loop or a `Sub` does the job.

#### Example
```basic
' GoTo jumps to a name label, and a line number works as a label too
Dim n As Integer
Again:
n += 1
If n Mod 2 = 0 Then GoTo Even
Print n & " is odd"
GoTo Check
Even:
Print n & " is even"
Check:
If n < 4 Then GoTo Again
20 Print "done at " & n
```
```output
1 is odd
2 is even
3 is odd
4 is even
done at 4
```

#### See also
[[GoSub]] · [[Do]] · [[For]] · [[control-flow]] · [[WB2007]] · [[WB2403]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference g, GetPixel to GoTo" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-8: Reference I, If to IsNot

**Files:**
- Create: `documentation/wasbas-manual/en/ref/i.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference I**

File: `documentation/wasbas-manual/en/ref/i.md`
`````markdown
---
id: reference-i
title: If to IsNot
summary: The keywords and builtins from If to IsNot, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with I. Each entry gives the form, the
rules and an example.

## If {#ref-if}

*Statement*

```syntax
If *condition* Then *statements* [Else *else statements*]

If *condition* Then
    *statements*
[ElseIf *condition* Then
    *statements*]
[Else
    *else statements*]
End If
```

Runs a group of statements only when a condition is `True`. The single-line form keeps the whole statement on one line.
The block form runs one of several groups, depending on which condition is `True`.

#### Parameters
- *condition* — a `Boolean` or a number. A number counts as `False` when it is 0 and as `True` otherwise.
- *statements* — the statements that run when the condition is `True`. In the single-line form they are separated by
  colons.
- *else statements* — the statements that run when no condition is `True`.

#### Remarks
- In the block form, `Then` ends the line of the `If`. The statements follow on the next lines, and the block ends with
  `End If`. A block `If` may have any number of `ElseIf` clauses and at most one `Else`, which comes last. See
  [[Else]] and [[ElseIf]].
- Only the first branch whose condition is `True` runs. Its statements run in order, and the rest of the statement is
  skipped.
- In the single-line form, everything after `Then` on the line belongs to the `If`. A single-line `If` has an `Else`
  part, but no `ElseIf`.
- A single-line `If` cannot contain a `For`, `Do`, `While`, `Select`, `Sub`, `Function` or another block; use the block
  form for those.
- A condition that is neither `Boolean` nor a number, such as a `String`, is compile error WB2106.
- The `AndAlso` and `OrElse` operators skip their right side when the left side already decides the result. Use them
  inside a condition when the right side must not run. See [[operators]].
- The chapter [[decisions]] teaches the block form and the single-line form in order.

#### Errors
- Compile error WB1010 when the keyword `Then` is missing after the condition.
- Compile error WB1013 when a block `If` has no `End If`.
- Compile error WB1027 when a single-line `If` contains a statement that needs a block.
- Compile error WB1018 when an `ElseIf` follows an `Else`, or a second `Else` appears.
- Compile error WB2106 when the condition is neither `Boolean` nor numeric.

#### Example
```basic
' A block If with ElseIf, and a single-line If with Else
Dim temp As Integer
For temp = 5 To 25 Step 10
    If temp < 10 Then
        Print temp & " cold"
    ElseIf temp < 20 Then
        Print temp & " mild"
    Else
        Print temp & " warm"
    End If
Next
Dim wet As Boolean = True
If wet Then Print "take an umbrella" Else Print "no umbrella"
```
```output
5 cold
15 mild
25 warm
take an umbrella
```

#### See also
[[Else]] · [[ElseIf]] · [[Select]] · [[AndAlso]] · [[control-flow]]

## ImageHeight {#ref-imageheight}

{{signatures ImageHeight}}

Returns the height of an image in pixels.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.

#### Returns
An `Integer`, at least 1.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image: 0, a number that was never
returned, or an image that is already freed.

#### Remarks
- `ImageWidth` and `ImageHeight` give the size that `CreateImage` or `LoadImage` gave the image. The size does not change
  while the image exists.
- Pixels are counted from 0 at the top left, so the last row has the number `ImageHeight(img) - 1`.

#### Example
```basic
' An image has a width and a height in pixels
Dim img As Integer = CreateImage(40, 24)
Print "size: " & ImageWidth(img) & " x " & ImageHeight(img)
FreeImage img
```
```output
size: 40 x 24
```

A handle that has been freed is no longer an image, and the same call then raises runtime error 5:

```basic runtime-error=5
Dim img As Integer = CreateImage(8, 8)
FreeImage img
Print ImageHeight(img)
```

#### See also
[[ImageWidth]] · [[CreateImage]] · [[LoadImage]] · [[FreeImage]] · [[images]]

## ImageWidth {#ref-imagewidth}

{{signatures ImageWidth}}

Returns the width of an image in pixels.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.

#### Returns
An `Integer`, at least 1.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image.

#### Remarks
- The width is the first number of the size that `CreateImage(w, h)` takes, or the width of the file that `LoadImage`
  loaded.
- The images themselves are described in [[images]].

#### Example
```basic
' Each pass makes a scratch image, measures it and frees it again
Dim n As Integer
Dim img As Integer
For n = 1 To 3
    img = CreateImage(16 * n, 16)
    Print "image " & img & " is " & ImageWidth(img) & " pixels wide"
    FreeImage img
Next
```
```output
image 1 is 16 pixels wide
image 2 is 32 pixels wide
image 3 is 48 pixels wide
```

#### See also
[[ImageHeight]] · [[CreateImage]] · [[LoadImage]] · [[FreeImage]] · [[images]]

## Imp {#ref-imp}

*Operator*

```syntax
*left* Imp *right*
```

Gives the logical implication of two values. On `Boolean` values the result is `False` only when the left side is `True`
and the right side is `False`. On whole numbers the operator works bit by bit, and `a Imp b` is the same as
`(Not a) Or b`.

#### Remarks
- `Imp` has the lowest precedence of all operators, below `Eqv`. Use parentheses when the operators are mixed. The full
  table is in [[operators]].
- Both sides must be `Boolean`, or both whole numbers, as for [[Eqv]]. A `Boolean` with a number is compile error
  WB2102.

#### Example
```basic
' Imp gives False only for True Imp False; on numbers it works bit by bit
Dim a As Integer = 12
Dim b As Integer = 10
Print a Imp b
Print (5 > 9) Imp (3 > 2)
Print True Imp False
```
```output
-5
True
False
```

#### See also
[[Eqv]] · [[Xor]] · [[Not]] · [[operators]]

## Implements {#ref-implements}

*Keyword*

```syntax
Class *name*
    Implements *interface* [, *interface* ...]
    ...
End Class
```

Declares that a class provides the members of one or more interfaces. The `Implements` line stands in the body of the
class, before its members.

#### Parameters
- *interface* — the name of an interface declared with [[Interface]].

#### Remarks
- A class that implements an interface gives every member of it as a member of the class, with the same name and the
  same parameters. The members are `Public` by default.
- A class can implement several interfaces; each name follows the keyword and is separated by a comma.
- Classes that have nothing in common can implement the same interface. A variable of the interface type can then
  hold an object of either class, and calls reach the member of the class that the object belongs to.
- A variable declared with the interface type can be assigned an object of any class that implements it. Compare the
  variable with `Nothing` by using [[Is]] and [[IsNot]].
- Classes and their members are described in [[classes]], and interfaces in [[interfaces]].

#### Errors
- Compile error WB2206 when the class does not provide a member of the interface.
- Compile error WB2203 when the name after `Implements` is not an interface.
- Compile error WB1031 when `Implements` stands after a member, or in an interface, a `Type` or an `Enum`.

#### Example
```basic
' A class that implements an interface provides each member as a Public member
Interface IShape
    Function Area() As Double
End Interface
Class Square
    Implements IShape
    Private side As Double
    Sub New(s As Double)
        side = s
    End Sub
    Function Area() As Double
        Return side * side
    End Function
End Class
Dim shape As IShape = New Square(3)
Print "area " & shape.Area()
```
```output
area 9
```

#### See also
[[Interface]] · [[Inherits]] · [[Class]] · [[classes]] · [[interfaces]]

## Import {#ref-import}

*Statement*

```syntax
Import *module* [. *module* ...]
```

Makes the public procedures, types and constants of another module of the project available to the program. The
statement names the module by its path, with a dot between the parts.

#### Parameters
- *module* — one part of the module name. `Import geometry` loads the file `geometry.bas`, and `Import Engine.Physics`
  loads the file `engine/physics.bas`, both from the folder of the entry file. The lookup ignores case.

#### Remarks
- An `Import` stands at the top level of the file, before every other statement except `Option`.
- A module file holds declarations only, such as procedures, types, constants and enums. Its `Public` members are
  visible to the file that imports it. See [[modules]].
- A module that is not in the project is compile error WB6005. A chain of imports that leads back to a file already
  being loaded is compile error WB4002.
- When two imported modules declare a public member of the same name, a plain use of the name is compile error WB2119.
  Such a name must be written with the module name in front.

#### Errors
- Compile error WB1030 when an `Import` stands after another statement, or inside a procedure or block.
- Compile error WB6005 when the module file is not in the project.
- Compile error WB4002 when imports form a cycle.
- Compile error WB4003 when a module file holds a statement that is not a declaration.

#### Example
```basic error=WB1030
' Import belongs to the top of the file, before the first statement
Print "first"
Import geometry
```

A program that imports a module needs the module's file in its project. This project has two files:

```basic project="shapes" file="main.bas" title="Importing a module"
' main.bas imports geometry.bas from the same project
Import geometry
Print "double of 21 is " & Twice(21)
```
```basic project="shapes" file="geometry.bas"
' A module holds declarations only; Public makes its procedures visible
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
double of 21 is 42
```

#### See also
[[modules]] · [[WB1030]] · [[WB6005]] · [[WB2119]]

## Inherits {#ref-inherits}

*Keyword*

```syntax
Class *name*
    Inherits *base*
    ...
End Class
```

Makes a class a subclass of another class, the *base class*. The subclass has the members of the base class, and it may
add members or replace members that the base class marks as `Overridable`.

#### Parameters
- *base* — the name of the class that is inherited.

#### Remarks
- `Inherits` stands in the body of the class, before its members. It can be used once, and before any `Implements`
  line.
- A class that is marked `NotInheritable` cannot be a base class. A class cannot inherit from itself.
- A subclass replaces a member of the base class with `Overrides`. The base class marks such a member `Overridable`,
  which means it has a body that a subclass may replace, or `MustOverride`, which means every subclass must supply it.
- `MyBase.Name(args)` calls the base class's version of a member, and `MyBase.New(args)` calls its constructor. The
  call `MyBase.New` must be the first statement of a constructor (WB2210).
- `TypeOf` tests the class of an object. See [[TypeOf]].
- Inheritance is described in [[inheritance]].

#### Errors
- Compile error WB2201 when a class inherits from itself.
- Compile error WB2202 when the name after `Inherits` is not a class.
- Compile error WB2204 when the base class is `NotInheritable`.
- Compile error WB2211 when the base class has no constructor without parameters, and the subclass does not call
  `MyBase.New` with arguments.
- Compile error WB1031 when `Inherits` stands after a member.

#### Example
```basic
' A subclass inherits Name and replaces Noise
Class Animal
    Public Name As String
    Sub New(n As String)
        Name = n
    End Sub
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class
Class Dog
    Inherits Animal
    Sub New(n As String)
        MyBase.New(n)
    End Sub
    Overrides Function Noise() As String
        Return "woof"
    End Function
End Class
Dim pets(1) As Animal
pets(0) = New Animal("Snail")
pets(1) = New Dog("Rex")
Dim i As Integer
For i = 0 To 1
    Print pets(i).Name & " says " & pets(i).Noise()
Next
```
```output
Snail says ...
Rex says woof
```

#### See also
[[Implements]] · [[MyBase]] · [[Class]] · [[inheritance]]

## InKey {#ref-inkey}

{{signatures InKey}}

Returns the next character that the player typed, or an empty string when none is waiting. Each call takes one character
out of the queue.

#### Returns
A `String` of one character, or `""`.

#### Errors
None.

#### Remarks
- The queue holds the characters of typed keys, in the order they were typed. A call that finds the queue empty gives
  `""` and does not wait.
- Each call takes one character, so a loop that calls `InKey` once per pass reads one character per pass. The chapters
  [[moving-pictures]] and [[first-game]] show the frame loop.
- Keys without a character, such as the arrow keys, are read with [[KeyDown]] instead.
- `InKey$` is the same builtin with the `$` suffix.
- The handbook's examples feed characters into the queue with the `keys` attribute of the example.

#### Example
```basic keys="ok"
' InKey takes one typed character per call; "" means the queue is empty
Dim k As String
Dim count As Integer
Do
    k = InKey
    If k = "" Then Exit Do
    count += 1
    Print "key " & count & ": " & k
Loop
Print "keys read: " & count
```
```output
key 1: o
key 2: k
keys read: 2
```

#### See also
[[KeyDown]] · [[KeyHit]] · [[Input]] · [[moving-pictures]] · [[input-devices]]

## Input {#ref-input}

*Statement*

```syntax
Input [*prompt* (; | ,)] *variable* [, *variable* ...]
```

Reads one line of text from the console and stores its fields in the variables. The line is echoed on the console after
the prompt, as it is when you type.

#### Parameters
- *prompt* — a string literal shown before the answer. A `;` after the prompt adds a question mark, and a `,` does not.
- *variable* — a variable, an array element or a field of a `TYPE` or class that receives one field of the line.

#### Remarks
- The fields are separated by commas. Spaces around an unquoted field are removed. A field in double quotes runs to its
  closing quote, so it may contain commas. The text after the closing quote up to the next comma is ignored.
- A field that is missing from the line is empty. A `String` variable receives the field as text.
- A numeric variable reads the number at the start of its field, as `Val` does, so text with no number gives 0.
- Without a prompt, `Input` shows a question mark before the answer.
- When the input has no more lines, the run stops at this statement with the stop reason `input_exhausted`. That is not
  a runtime error.
- [[LineInput]] reads a whole line into one `String`, commas and all. Use it for text that may contain commas.
- The console is described in [[input]].

#### Errors
- Compile error WB2014 when a target is not a variable, array element or field.

#### Example
```basic stdin="4,5"
' Input reads one line; the commas split it into the two targets
Dim a As Integer
Dim b As Integer
Input "Two numbers"; a, b
Print "sum " & (a + b)
```
```output
Two numbers? 4,5
sum 9
```

#### See also
[[LineInput]] · [[Print]] · [[Val]] · [[input]]

## InStr {#ref-instr}

{{signatures InStr}}

Returns the position of the first occurrence of *find* in *s*, counted from 1, or 0 when *find* does not occur. The search
can begin at a given position.

#### Parameters
- *start* — the position where the search begins, counted from 1. It must not be less than 1.
- *s* — the text to search.
- *find* — the text to look for. Its match is case-sensitive.

#### Returns
An `Integer`: the position of the match, or 0 when there is none.

#### Errors
Runtime error 5 (Illegal function call) when *start* is less than 1.

#### Remarks
- The positions count UTF-16 code units, as [[Len]] does.
- An empty *find* gives *start*, as long as *start* is not past the end of *s*.
- A *start* past the end of *s* gives 0.
- The search compares the characters exactly. Use [[LCase]] on both texts for a search that ignores case.

#### Example
```basic
' InStr finds the first match, from a start position when one is given
Dim s As String = "banana"
Print "first an at " & InStr(s, "an")
Print "an from 3 at " & InStr(3, s, "an")
Print "xyz at " & InStr(s, "xyz")
Print "empty find at " & InStr(s, "")
```
```output
first an at 2
an from 3 at 4
xyz at 0
empty find at 1
```

#### See also
[[Mid]] · [[Left]] · [[Len]] · [[LCase]] · [[strings]]

## Int {#ref-int}

{{signatures Int}}

Rounds *x* down to the nearest whole number, toward negative infinity. For a negative number the result is further from
zero than the number itself.

#### Parameters
- *x* — the number to round. It may be an `Integer`, `Long`, `Single` or `Double`.

#### Returns
A number of the same type as *x*. `Int(3.7)` is the `Double` 3, and `Int(7)` is the `Integer` 7.

#### Errors
None.

#### Remarks
- For positive numbers `Int` and [[Fix]] agree. For negative numbers `Fix` moves toward zero and `Int` moves down, so
  `Int(-3.7)` is -4 and `Fix(-3.7)` is -3.
- To store the result in an `Integer` variable, convert it with [[CInt]].
- Compare [[CInt]], which rounds to the nearest whole number, half to even.

#### Example
```basic
' Int rounds down; Fix drops the fraction toward zero
Print "Int(3.7) = " & Int(3.7)
Print "Int(-3.7) = " & Int(-3.7)
Print "Int(7) = " & Int(7)
Print "Fix(-3.7) = " & Fix(-3.7)
```
```output
Int(3.7) = 3
Int(-3.7) = -4
Int(7) = 7
Fix(-3.7) = -3
```

#### See also
[[Fix]] · [[CInt]] · [[Abs]] · [[math]]

## Integer {#ref-integer}

*Type*

```syntax
Dim *name* As Integer [= *value*]
```

A 32-bit whole number. Its values run from -2147483648 to 2147483647. A new `Integer` variable starts as 0.

#### Remarks
- Arithmetic on `Integer` values wraps around at the limits, as in two's complement. `2147483647 + 1` is -2147483648.
  With `Option Checked On`, an overflow raises runtime error 6 (Overflow) instead.
- Assigning a `Double` to an `Integer` rounds the value to the nearest whole number, half to even, and the compiler
  gives warning WB3101. [[CInt]] does the same conversion on purpose.
- A whole-number literal is an `Integer` when it fits, and a [[Long]] otherwise. The other types are described in
  [[types]].

#### Example
```basic
' Integer arithmetic wraps around at its limits
Dim big As Integer = 2147483647
Print big + 1
Print "sum " & (CInt(2.5) + CInt(3.5))
```
```output
-2147483648
sum 6
```

#### See also
[[Long]] · [[Double]] · [[CInt]] · [[Option]] · [[types]]

## Interface {#ref-interface}

*Statement*

```syntax
Interface *name*
    Function *name*([*parameter*, ...]) As *type*
    Sub *name*([*parameter*, ...])
    Property *name* As *type*
End Interface
```

Declares an interface: a list of members without bodies that a class can promise to provide. A class says which
interfaces it implements with [[Implements]].

#### Parameters
- *name* — the name of the interface. Interface names conventionally begin with `I`.
- *parameter* — a parameter as in a `Function`, with its name and type.

#### Remarks
- An interface holds `Function`, `Sub` and `Property` members. A constant or an operator is not allowed in an interface:
  compile error WB1031.
- The members of an interface are public. A class that implements it gives them the same names and parameter lists.
- A variable of an interface type holds any object whose class implements the interface. Its default is `Nothing`.
- An interface type is a reference type, and `Is`, `IsNot` and `Nothing` work on it.
- Interfaces are described in [[interfaces]].

#### Errors
- Compile error WB1031 when an interface contains a member that is not a `Function`, `Sub` or `Property`.
- Compile error WB2203 when a class or a variable uses a name as an interface that is not one.

#### Example
```basic
' Unrelated classes implement one interface; calls through it reach each class
Interface IGreeter
    Function Greet(who As String) As String
End Interface
Class English
    Implements IGreeter
    Function Greet(who As String) As String
        Return "hello " & who
    End Function
End Class
Class Pirate
    Implements IGreeter
    Function Greet(who As String) As String
        Return "ahoy " & who
    End Function
End Class
Sub Meet(g As IGreeter, who As String)
    Print g.Greet(who)
End Sub
Dim e As New English
Dim p As New Pirate
Meet e, "ann"
Meet p, "bob"
```
```output
hello ann
ahoy bob
```

#### See also
[[Implements]] · [[Class]] · [[Is]] · [[interfaces]]

## Is {#ref-is}

*Operator*

```syntax
*left* Is *right*
```

Compares two references. The result is `True` when both sides refer to the same object, or when both are `Nothing`.
`Is` works on objects, interface values, function values and `Nothing`. It compares identity, not content.

#### Remarks
- Two variables that hold the same object are `Is` each other. Two objects with equal fields are not, because they are two
  objects.
- `IsNot` is the negation of `Is`.
- `Is` also appears in [[Select]] as `Case Is`, where it introduces a comparison with a value. That form is not this
  operator.
- `TypeOf x Is T` is a separate form that tests the class of an object; see [[TypeOf]].
- Numbers, `String` values and `Boolean` values are compared with `=`, not with `Is`.

#### Errors
- Compile error WB2131 when an operand is not an object, interface, function value or `Nothing`. The message names the
  operator and the type that was found.

#### Example
```basic
' Is compares references: two variables can name one object
Class Box
    Public Size As Integer
End Class
Dim first As New Box
Dim second As Box = first
Dim other As New Box
Dim spare As Box
Print "same: " & (second Is first)
Print "other: " & (other Is first)
Print "spare is nothing: " & (spare Is Nothing)
Print "other is not first: " & (other IsNot first)
```
```output
same: True
other: False
spare is nothing: True
other is not first: True
```

#### See also
[[IsNot]] · [[Nothing]] · [[TypeOf]] · [[Select]] · [[classes]]

## IsNot {#ref-isnot}

*Operator*

```syntax
*left* IsNot *right*
```

Compares two references and gives `True` when they do not refer to the same object. `a IsNot b` is the same as
`Not (a Is b)`.

#### Remarks
- `IsNot` is the usual way to test that an object variable holds an object, as in `If node IsNot Nothing Then`.
- The operands are the same kinds of values as for [[Is]]: objects, interface values, function values and `Nothing`.
- A `Nothing` on one side and an object on the other gives `True`.

#### Errors
- Compile error WB2131 when an operand is not an object, interface, function value or `Nothing`.

#### Example
```basic
' IsNot tests whether an object variable holds an object
Class Box
    Public Size As Integer
End Class
Dim crate As New Box
Dim parcel As Box
Print "parcel is set: " & (parcel IsNot Nothing)
Print "crate is set: " & (crate IsNot Nothing)
```
```output
parcel is set: False
crate is set: True
```

#### See also
[[Is]] · [[Nothing]] · [[TypeOf]] · [[classes]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference i, If to IsNot" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-9: Reference J, JoyAxis to JoyDown

**Files:**
- Create: `documentation/wasbas-manual/en/ref/j.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference J**

File: `documentation/wasbas-manual/en/ref/j.md`
`````markdown
---
id: reference-j
title: JoyAxis to JoyDown
summary: The gamepad builtins JoyAxis, JoyCount and JoyDown, with their forms, rules and examples.
---

This part of the reference covers every builtin whose name starts with J. They read gamepads, and each of them gives a
value without a gamepad, so a program that has none still runs. Each entry gives the form, the rules and an example.

## JoyAxis {#ref-joyaxis}

{{signatures JoyAxis}}

Returns the position of one axis of a gamepad, from -1 to 1.

#### Parameters
- *axis* — the number of the axis, from 0 to 3. The meaning of each number follows the order in which the browser's
  Gamepad API reports the axes of the pad.
- *pad* — the number of the gamepad, from 1 to 4, in the order in which the gamepads are connected. Without it, the first
  gamepad is read.

#### Returns
A `Double` from -1 to 1. A reading whose size is less than 0.15 is reported as 0, so that a stick at rest reads 0.

#### Errors
None. An *axis* outside 0 to 3, or a *pad* outside 1 to 4, gives 0.

#### Remarks
- Read the axis once per frame and use the value to move something. A value of 0 means the stick is in the middle, and
  -1 or 1 means that it is pushed to one end.
- The reading is 0 in every run without a gamepad, such as the handbook's examples.
- [[JoyDown]] reads the buttons of the same gamepad, and [[JoyCount]] tells you how many gamepads are connected.
- The chapter [[input-devices]] describes the input devices together.

#### Example
```basic
' Without a gamepad every axis reads 0, and the pad count is 0
Print "pads: " & JoyCount
Print "axis 0: " & JoyAxis(0)
Print "axis 3 of pad 2: " & JoyAxis(3, 2)
```
```output
pads: 0
axis 0: 0
axis 3 of pad 2: 0
```

#### See also
[[JoyDown]] · [[JoyCount]] · [[KeyDown]] · [[MouseX]] · [[input-devices]]

## JoyCount {#ref-joycount}

{{signatures JoyCount}}

Returns the number of gamepads that are connected.

#### Returns
An `Integer`, 0 or more. Only the first four gamepads can be read by [[JoyDown]] and [[JoyAxis]].

#### Errors
None.

#### Remarks
- Use `JoyCount` to find out whether a gamepad is present before you read it. A program that works with the keyboard
  alone can skip the gamepad code when the count is 0.
- The count is 0 in every run without a gamepad, such as the handbook's examples.

#### Example
```basic
' JoyCount is the number of connected gamepads
Dim pads As Integer = JoyCount
If pads = 0 Then
    Print "no gamepad: use the keyboard"
Else
    Print "gamepads: " & pads
End If
```
```output
no gamepad: use the keyboard
```

#### See also
[[JoyDown]] · [[JoyAxis]] · [[input-devices]]

## JoyDown {#ref-joydown}

{{signatures JoyDown}}

Returns `True` while a button of a gamepad is held down.

#### Parameters
- *button* — the number of the button, from 0 to 16. The meaning of each number follows the order in which the browser's
  Gamepad API reports the buttons of the pad.
- *pad* — the number of the gamepad, from 1 to 4, in the order in which the gamepads are connected. Without it, the
  first gamepad is read.

#### Returns
A `Boolean`: `True` while the button is held down, `False` otherwise.

#### Errors
None. A *button* outside 0 to 16, or a *pad* that is not connected, gives `False`.

#### Remarks
- `JoyDown` is `True` for as long as the button is held, so a frame loop that reads it sees the button on every frame
  that it is held. For an action that must happen once per press, a program remembers the earlier reading and reacts
  only when the value changes from `False` to `True`.
- The reading is `False` in every run without a gamepad, such as the handbook's examples.
- The keyboard equivalents are [[KeyDown]] and [[KeyHit]].

#### Example
```basic
' Without a gamepad no button is down, so the action never runs
Dim jumping As Boolean = JoyDown(0)
Print "button 0 down: " & jumping
Print "button 0 of pad 2 down: " & JoyDown(0, 2)
Print "button 40 down: " & JoyDown(40)
```
```output
button 0 down: False
button 0 of pad 2 down: False
button 40 down: False
```

#### See also
[[JoyAxis]] · [[JoyCount]] · [[KeyDown]] · [[MouseDown]] · [[input-devices]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference j, JoyAxis to JoyDown" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-10: Reference K, KeyDown to KeyHit

**Files:**
- Create: `documentation/wasbas-manual/en/ref/k.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference K**

File: `documentation/wasbas-manual/en/ref/k.md`
`````markdown
---
id: reference-k
title: KeyDown to KeyHit
summary: The keyboard builtins KeyDown and KeyHit, with their forms, key codes, rules and examples.
---

This part of the reference covers the two keyboard builtins whose name starts with K. Both take a key code, and the
codes are named with constants that start with `KEY_`. The complete list of key codes is in [[keys-colors]]. Each
entry gives the form, the rules and an example.

## KeyDown {#ref-keydown}

{{signatures KeyDown}}

Returns `True` while a key is held down, and `False` as soon as the key is let go.

#### Parameters
- *key* — the code of the key, such as `KEY_LEFT` or `KEY_A`. Each key has one constant that the keyboard table of
  [[keys-colors]] lists.

#### Returns
A `Boolean`.

#### Errors
None. A *key* that is not one of the key codes gives `False`.

#### Remarks
- `KeyDown` reports the state of the key at the moment of the call. A frame loop calls it once per frame, so a key that
  is held through several frames is `True` in each of them. Multiply the movement by [[DeltaTime]] or update in
  [[FixedStep]] steps, so that the speed does not depend on the frame rate.
- A key pressed and released between two calls is not reported by `KeyDown`. Use [[KeyHit]] for a press that must not
  be missed.
- `KeyDown` reads the keyboard only. For gamepads, use [[JoyDown]].
- Typed characters are read with [[InKey]], which gives each character once, in the order it was typed.
- The `hold` attribute of an example fence presses keys for the run: `hold="LEFT@0+3"` holds the left arrow from frame 0
  for 3 frames. `KeyDown` and `KeyHit` see these presses exactly as they see real ones.
- The chapter [[moving-pictures]] shows the frame loop with `KeyDown`.

#### Example
```basic hold="LEFT@0+3"
' KeyDown is True for the held key and False for every other key code
Print "left arrow: " & KeyDown(KEY_LEFT)
Print "space: " & KeyDown(KEY_SPACE)
Print "a code that is no key: " & KeyDown(-5)
```
```output
left arrow: True
space: False
a code that is no key: False
```

A frame loop that moves a box while the left arrow is held. The left arrow is held from frame 2 for 10 frames, so the box
moves in those frames only:

```basic graphics frames=30 hold="LEFT@2+10" title="A box that moves while the left arrow is held"
' KeyDown is True while the left arrow is held; the hold attribute presses it from frame 2
Screen 320, 180
Dim x As Double = 160
Dim frame As Integer
For frame = 1 To 30
    If KeyDown(KEY_LEFT) Then x -= 2
    Cls RGB(16, 24, 48)
    Rect x - 20, 150, 40, 10, RGB(80, 200, 120)
    Flip
Next
```

#### See also
[[KeyHit]] · [[InKey]] · [[JoyDown]] · [[MouseDown]] · [[Flip]] · [[keys-colors]]

## KeyHit {#ref-keyhit}

{{signatures KeyHit}}

Returns `True` once for each press of a key. A call that returns `True` clears the presses of that key, so the next call
returns `True` only after a new press.

#### Parameters
- *key* — the code of the key, such as `KEY_SPACE` or `KEY_ESCAPE`. The codes are listed in [[keys-colors]].

#### Returns
A `Boolean`: `True` when the key was pressed since the last `KeyHit` for that key, `False` otherwise.

#### Errors
None. A *key* that is not one of the key codes gives `False`.

#### Remarks
- Each key has its own count of presses. Reading `KeyHit` for `KEY_A` does not change the count for `KEY_SPACE`.
- A key that is held down counts as one press. Holding it does not give more presses, so a program that wants a second
  press must release the key first.
- A press is counted once, on the frame where it starts. The count is kept until a `KeyHit` call for that key reads it,
  so `KeyHit` is the function for actions that must happen once per press, such as firing a shot or opening a menu.
- In the `hold` attribute, `KEY@n` starts the press on frame n; a press that starts on frame 0 is in effect before the
  first `Flip`.
- [[KeyDown]] reports a key while it is held, and `KeyHit` reports each press once. Choose the one that matches the
  action.

#### Example
```basic hold="SPACE@0+1"
' One press of space: the first KeyHit reads it, the second finds it already used
Print "space hit: " & KeyHit(KEY_SPACE)
Print "space hit again: " & KeyHit(KEY_SPACE)
Print "A hit: " & KeyHit(KEY_A)
```
```output
space hit: True
space hit again: False
A hit: False
```

#### See also
[[KeyDown]] · [[InKey]] · [[MouseHit]] · [[JoyDown]] · [[keys-colors]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference k, KeyDown to KeyHit" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-11: Reference L, LBound to LTrim

**Files:**
- Create: `documentation/wasbas-manual/en/ref/l.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference L**

File: `documentation/wasbas-manual/en/ref/l.md`
`````markdown
---
id: reference-l
title: LBound to LTrim
summary: The keywords, builtins and the List class from LBound to LTrim, with their forms, rules and examples.
---

This part of the reference covers every keyword, builtin and prelude class whose name starts with L. The class `List`
has its own entry, and one heading for each of its members. Each entry gives the form, the rules and an example.

## LBound {#ref-lbound}

{{signatures LBound}}

Returns the lower bound of one dimension of an array. For an array declared `Dim a(5)` the lower bound is 0, and for
`Dim a(1 To 5)` it is 1.

#### Parameters
- *a* — an array of any type and any number of dimensions.
- *dimension* — the dimension to ask about, counted from 1. Without it, the first dimension is used.

#### Returns
An `Integer`.

#### Errors
Runtime error 9 (Subscript out of range) when *dimension* is less than 1 or greater than the number of dimensions of *a*.

#### Remarks
- `LBound` and [[UBound]] together give the bounds that `For Each` and the index checks use. An array's elements run from
  `LBound` to `UBound` in each dimension.
- The lower bound of a dynamic array is the one given by the `ReDim` that allocated it.
- The arrays are described in [[arrays]].

#### Example
```basic
' LBound and UBound give the bounds of each dimension
Dim scores(1 To 3) As Integer
Dim grid(2, 4) As Integer
Print "scores: " & LBound(scores) & " to " & UBound(scores)
Print "grid rows: " & LBound(grid, 1) & " to " & UBound(grid, 1)
Print "grid columns: " & LBound(grid, 2) & " to " & UBound(grid, 2)
```
```output
scores: 1 to 3
grid rows: 0 to 2
grid columns: 0 to 4
```

A dimension that the array does not have raises runtime error 9:

```basic runtime-error=9
Dim scores(1 To 3) As Integer
Print UBound(scores, 2)
```

#### See also
[[UBound]] · [[Erase]] · [[ReDim]] · [[arrays]]

## LCase {#ref-lcase}

{{signatures LCase}}

Returns the text with its upper-case letters changed to lower case. `LCase$` is the same builtin.

#### Parameters
- *s* — the text to convert.

#### Returns
A `String` of the same length as *s*.

#### Errors
None.

#### Remarks
- Only the ASCII letters `A` to `Z` and the Latin-1 letters are changed. Other characters, including digits, spaces and
  punctuation, stay as they are.
- The conversion does not change the length of the text, so `Len` gives the same value before and after.
- The opposite conversion is [[UCase]]. Compare two texts without regard to case by converting both with `LCase`
  first.

#### Example
```basic
' LCase changes capital letters; digits and spaces stay
Dim s As String = "WasBas IS Fun"
Print LCase(s)
Print "same as before: " & (LCase(s) = s)
Print LCase$("MiXeD 123")
```
```output
wasbas is fun
same as before: False
mixed 123
```

#### See also
[[UCase]] · [[Len]] · [[strings]]

## Left {#ref-left}

{{signatures Left}}

Returns the first *n* characters of *s*. `Left$` is the same builtin.

#### Parameters
- *s* — the text to cut.
- *n* — the number of characters to keep, counted in UTF-16 code units.

#### Returns
A `String`: the first *n* characters of *s*. When *n* is larger than the length of *s*, the whole of *s* is returned.

#### Errors
Runtime error 5 (Illegal function call) when *n* is negative.

#### Remarks
- `Left(s, 0)` is the empty string.
- [[Right]] and [[Mid]] cut other parts of the text. [[Len]] gives the length that *n* is compared with.

#### Example
```basic
' Left keeps the first characters; a count past the end keeps all of them
Dim word As String = "WasBas"
Print Left(word, 3)
Print "[" & Left(word, 0) & "]"
Print Left$(word, 100)
```
```output
Was
[]
WasBas
```

A negative count is not allowed:

```basic runtime-error=5
Dim word As String = "WasBas"
Print Left(word, -1)
```

#### See also
[[Right]] · [[Mid]] · [[Len]] · [[strings]]

## Len {#ref-len}

{{signatures Len}}

Returns the number of characters in a string, counted in UTF-16 code units.

#### Parameters
- *s* — the text to measure.

#### Returns
An `Integer`. The empty string has the length 0.

#### Errors
None.

#### Remarks
- A character outside the Basic Multilingual Plane, such as an emoji, takes two code units, so it counts as 2.
- `Len` counts the characters that `Left`, `Right`, `Mid` and `InStr` use for their positions.
- To count the numbers of a number as text, convert it with `Str` first.

#### Example
```basic
' Len counts the characters of a string; the empty string has length 0
Dim title As String = "WasBas"
Print "length: " & Len(title)
Print "empty: " & Len("")
Print "quoted: " & Len("say ""hi""")
```
```output
length: 6
empty: 0
quoted: 8
```

#### See also
[[Left]] · [[Mid]] · [[InStr]] · [[Str]] · [[strings]]

## Let {#ref-let}

*Keyword*

```syntax
[Let] *variable* = *expression*
[Let] *variable* *operator*= *expression*
```

Assigns a value to a variable. `Let` is optional, and it says nothing more than a plain assignment does.

#### Remarks
- `Let x = 5` and `x = 5` are the same statement. Most programs leave `Let` out.
- The compound assignments `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=` also work after `Let`.
- The target may be a variable, an array element or a field of a `TYPE` or class.

#### Example
```basic
' Let is optional; the statement works the same with or without it
Dim x As Integer
Let x = 5
Let x = x * 3
x = x + 1
Print "x = " & x
```
```output
x = 16
```

#### See also
[[Dim]] · [[Const]] · [[variables]]

## LF {#ref-lf}

{{signatures LF}}

The line feed character, `Chr(10)`. Put it into a string to start a new line inside the text.

#### Remarks
- `LF` is one character long. `CRLF` is a carriage return followed by a line feed, and `QUOTE` is a double quote.
- `Print` ends its line on its own. Use `LF` only to make a line break in the middle of a string.

#### Example
```basic
' LF starts a new line inside a string
Print "first line" & LF & "second line"
Print "length of LF: " & Len(LF)
```
```output
first line
second line
length of LF: 1
```

#### See also
[[CRLF]] · [[QUOTE]] · [[TAB]] · [[strings]]

## Line {#ref-line}

{{signatures Line}}

Draws a straight line from one point to another, in the colour given. The line has the width that [[LineWidth]] sets.

#### Parameters
- *x1*, *y1* — the start point, in pixels, as `Double` values.
- *x2*, *y2* — the end point, in pixels, as `Double` values.
- *color* — the colour, in the form `&HRRGGBB` that [[RGB]] returns.

#### Errors
None.

#### Remarks
- Like the other drawing commands, `Line` opens the graphics screen when it is the first command to draw, and the screen
  is 640 by 360 pixels unless [[Screen]] set another size.
- The statement has no parentheses, as in `Line 10, 10, 300, 160, RGB(255, 0, 0)`.
- `Line Input` is a different statement that reads text. See [[LineInput]].
- The drawing commands are described in [[drawing-commands]].

#### Example
```basic graphics title="Lines of two widths"
' Line draws from the first point to the second; LineWidth sets the thickness
Screen 320, 180
Cls RGB(16, 24, 48)
LineWidth 6
Line 20, 20, 300, 160, RGB(255, 200, 0)
LineWidth 1
Line 300, 20, 20, 160, RGB(0, 200, 255)
Flip
```

#### See also
[[LineWidth]] · [[PSet]] · [[Rect]] · [[Circle]] · [[drawing-commands]]

## LineInput {#ref-lineinput}

*Statement*

```syntax
Line Input [*prompt* (; | ,)] *variable*
LineInput [*prompt* (; | ,)] *variable*
```

Reads one whole line of text from the console into a `String` variable. The line may contain commas, quotes and leading
spaces, and none of them is special.

#### Parameters
- *prompt* — a string literal shown before the answer. The prompt is printed exactly as written, so no question mark is
  added.
- *variable* — a `String` variable, an array element or a field.

#### Remarks
- The two spellings `Line Input` and `LineInput` are the same statement.
- The line is echoed on the console after the prompt, as it is when you type. The line feed that ends the line is not
  stored.
- When the input has no more lines, the run stops at this statement with the stop reason `input_exhausted`.
- [[Input]] splits the line into fields at its commas and converts numbers. Use `LineInput` for text, and `Input` for
  numbers.
- The console is described in [[input]].

#### Errors
- Compile error WB2104 when the target is not a `String`.
- Compile error WB2014 when the target is not a variable, array element or field.

#### Example
```basic stdin="Ada, Lovelace\n  lead"
' Line Input reads the whole line, commas and leading spaces included
Dim name As String
Line Input "Name: "; name
Print "[" & name & "]"
Line Input name
Print "length " & Len(name)
```
```output
Name: Ada, Lovelace
[Ada, Lovelace]
  lead
length 6
```

A numeric target is a mistake; the compiler reports it:

```basic error=WB2104
Dim age As Integer
Line Input "Age: "; age
```

#### See also
[[Input]] · [[Print]] · [[input]]

## LineWidth {#ref-linewidth}

{{signatures LineWidth}}

Sets the width of lines and outlines, in pixels, for every drawing command that follows.

#### Parameters
- *w* — the width in pixels, as a `Double`.

#### Remarks
- The width applies to [[Line]] and to the outlines of shapes drawn with `False` as the last argument, such as
  `Rect x, y, w, h, color, False`.
- Values below 0.1 are raised to 0.1, and values above 64 are lowered to 64. A width that is not a number gives 1.
- `LineWidth` does not change filled shapes.
- The width stays until the next `LineWidth` call.

#### Errors
None.

#### Example
```basic graphics title="Outlines at width 4"
' LineWidth sets the thickness of lines and of outlines
Screen 320, 180
Cls RGB(16, 24, 48)
LineWidth 4
Rect 40, 40, 100, 60, RGB(255, 200, 0), False
LineWidth 1
Circle 240, 90, 30, RGB(80, 200, 120), False
Flip
```

#### See also
[[Line]] · [[Rect]] · [[Circle]] · [[drawing-commands]]

## List {#cls-list}

*Class*

```syntax
Dim *name* As New List(Of *T*)
Dim *name* As List(Of *T*) = New List(Of *T*)()
```

A `List` is a growing, ordered collection of items that all have the type *T*. The items keep the order in which they
were added, and each item has an index that counts from 0. `List` is part of the prelude, so a program can use it
without an `Import`. It is a generic class, described in [[generics]], and the collections of WasBas are described in
[[collections]].

A new list is empty. Add items with `Add` or `Insert`, read and change them with the index in parentheses, such as
`names(0)`, and remove them with `Remove`, `RemoveAt` or `RemoveAll`.

#### Remarks
- The storage grows by itself. It doubles when it is full, and starts with room for 8 items, so `Add` takes a constant
  time on average.
- `Insert`, `RemoveAt` and `Remove` move the items behind the change, so each takes time in proportion to the number of
  items. `IndexOf`, `Contains` and `Remove` search from the first item, so they also take time in proportion to the
  number of items. `Sort` takes time in proportion to *n* times the logarithm of *n*.
- An index outside the list raises runtime error 9 (Subscript out of range).
- The items of a list are compared with `=` for numbers and `String` values, and by reference for objects. A `TYPE`
  item is compared with its own `=` operator when it declares one, and field by field otherwise.
- `For Each` walks a list in the order of its items. See [[For]].

#### Example
```basic
' A List keeps its items in insertion order and grows as you add
Dim names As New List(Of String)
names.Add("Ada")
names.Add("Grace")
names.Insert(1, "Linus")
Print "count: " & names.Count
For Each who As String In names
    Print who
Next
Print "first: " & names(0)
```
```output
count: 3
Ada
Linus
Grace
first: Ada
```

#### See also
[[Map]] · [[Set]] · [[Queue]] · [[Stack]] · [[generics]] · [[collections]]

### List.New {#cls-list-new}

Creates an empty list. A `Dim` with `As New` does the same.

#### Parameters
None. The constructor has no arguments.

#### Returns
A new `List(Of T)` with no items.

#### Remarks
- Both spellings in the syntax box create an empty list. A variable of the list type holds a reference to its list, so
  two variables can name one list.

#### Example
```basic
' New creates an empty list; Dim with As New does the same
Dim empty As New List(Of Integer)
Dim other As List(Of Integer) = New List(Of Integer)()
Print "empty: " & empty.Count & ", other: " & other.Count
```
```output
empty: 0, other: 0
```

#### See also
[[List]] · [[List.Clear]]

### List.Add {#cls-list-add}

Appends an item at the end of the list.

#### Parameters
- *item* — the item to add. Its type is *T*.

#### Remarks
- The new item gets the index that is one more than the last index. `Count` goes up by one.
- The list grows when it is full, as the class overview describes.

#### Example
```basic
' Add appends at the end; the indexes count from 0
Dim scores As New List(Of Integer)
scores.Add(70)
scores.Add(85)
Print "total: " & (scores(0) + scores(1))
Print "count: " & scores.Count
```
```output
total: 155
count: 2
```

#### See also
[[List.Insert]] · [[List.Count]] · [[List]]

### List.Clear {#cls-list-clear}

Removes every item from the list and releases its storage. The list is empty afterwards and can be used again.

#### Remarks
- After `Clear`, `Count` is 0, and `Add` works as on a new list.

#### Example
```basic
' Clear empties the list; it can be filled again
Dim tags As New List(Of String)
tags.Add("a")
tags.Clear()
Print "count after Clear: " & tags.Count
tags.Add("b")
Print "first: " & tags(0)
```
```output
count after Clear: 0
first: b
```

#### See also
[[List.Remove]] · [[List.RemoveAll]] · [[List]]

### List.Contains {#cls-list-contains}

Tells whether an item equal to *item* is in the list.

#### Parameters
- *item* — the item to look for.

#### Returns
A `Boolean`: `True` when an equal item is in the list, `False` otherwise.

#### Remarks
- `Contains` is the same test as [[List.IndexOf]] with a result of -1 or more. Equality follows the rules of
  the class overview.

#### Example
```basic
' Contains tests for an equal item
Dim colours As New List(Of String)
colours.Add("red")
colours.Add("blue")
Print "blue: " & colours.Contains("blue")
Print "green: " & colours.Contains("green")
```
```output
blue: True
green: False
```

#### See also
[[List.IndexOf]] · [[List.Remove]] · [[List]]

### List.Count {#cls-list-count}

A read-only property that gives the number of items in the list.

#### Returns
An `Integer`, 0 or more.

#### Remarks
- The property has no setter. The number of items changes only with `Add`, `Insert`, `Remove`, `RemoveAt`, `RemoveAll`
  and `Clear`.
- The last item has the index `Count - 1`.

#### Example
```basic
' Count is the number of items; the last index is one less
Dim nums As New List(Of Integer)
Dim i As Integer
For i = 1 To 4
    nums.Add(i * i)
Next
Print "count: " & nums.Count
Print "last: " & nums(nums.Count - 1)
```
```output
count: 4
last: 16
```

#### See also
[[List.Add]] · [[List.Clear]] · [[List]]

### List.IndexOf {#cls-list-indexof}

Gives the index of the first item equal to *item*.

#### Parameters
- *item* — the item to look for.

#### Returns
An `Integer`: the index of the first equal item, counted from 0, or -1 when no item is equal.

#### Remarks
- The search starts at the first item and stops at the first match, so a repeated item gives the index of its first
  occurrence.

#### Example
```basic
' IndexOf gives the position of the first match, or -1
Dim tags As New List(Of String)
tags.Add("b")
tags.Add("a")
tags.Add("b")
Print "first b at " & tags.IndexOf("b")
Print "x at " & tags.IndexOf("x")
```
```output
first b at 0
x at -1
```

#### See also
[[List.Contains]] · [[List.Remove]] · [[List]]

### List.Insert {#cls-list-insert}

Puts an item in front of the item that has the index *index*. The items behind it move one index up.

#### Parameters
- *index* — the position of the new item, from 0 to `Count`. The position `Count` appends the item at the end.
- *item* — the item to insert.

#### Errors
Runtime error 9 (Subscript out of range) when *index* is less than 0 or greater than `Count`.

#### Remarks
- Inserting at 0 puts the item first, and inserting at `Count` puts it last, as `Add` does.

#### Example
```basic
' Insert puts an item at an index; the position Count appends
Dim queue As New List(Of String)
queue.Add("second")
queue.Insert(0, "first")
queue.Insert(queue.Count, "third")
For Each item As String In queue
    Print item
Next
```
```output
first
second
third
```

#### See also
[[List.Add]] · [[List.RemoveAt]] · [[List]]

### List.Item {#cls-list-item}

The default property of the list: the item at an index. `nums(i)` and `nums.Item(i)` are the same, and the property
can be read and written.

#### Parameters
- *index* — the index of the item, from 0 to `Count - 1`.

#### Returns
The item of type *T*.

#### Errors
Runtime error 9 (Subscript out of range) when *index* is less than 0 or not less than `Count`. Reading and writing both
raise it.

#### Remarks
- Writing to an index that exists replaces the item there. Writing to an index outside the list raises the same error.
- To add an item at the end, use [[List.Add]], not an index.

#### Example
```basic
' The item at an index can be read and written; nums(1) and nums.Item(1) are the same item
Dim nums As New List(Of Integer)
nums.Add(10)
nums.Add(20)
nums(1) = 25
nums.Item(0) += 5
Print "items: " & nums(0) & " and " & nums(1)
```
```output
items: 15 and 25
```

An index that is not in the list raises runtime error 9:

```basic runtime-error=9
Dim nums As New List(Of Integer)
nums.Add(10)
Print nums(1)
```

#### See also
[[List.Count]] · [[List.Add]] · [[List]] · [[arrays]]

### List.Remove {#cls-list-remove}

Removes the first item equal to *item*.

#### Parameters
- *item* — the item to remove.

#### Returns
A `Boolean`: `True` when an item was removed, `False` when no item was equal.

#### Remarks
- Only the first equal item goes. Other equal items stay in the list.
- The items behind the removed item move one index down.

#### Example
```basic
' Remove takes out the first equal item and reports whether it found one
Dim tags As New List(Of String)
tags.Add("b")
tags.Add("a")
tags.Add("b")
Print "removed: " & tags.Remove("b")
Print "removed: " & tags.Remove("z")
Print "items: " & tags(0) & tags(1) & ", count " & tags.Count
```
```output
removed: True
removed: False
items: ab, count 2
```

#### See also
[[List.RemoveAt]] · [[List.RemoveAll]] · [[List.Contains]] · [[List]]

### List.RemoveAll {#cls-list-removeall}

Removes every item for which a test function returns `True`.

#### Parameters
- *match* — a function that takes one item and returns a `Boolean`. A lambda is the usual form, such as
  `Function(w) Len(w) = 4`. See [[lambdas]].

#### Returns
An `Integer`: the number of items that were removed.

#### Remarks
- The function is called once for each item, in order from the first to the last. The items that stay keep their order.
- Removing items does not change the order of the others.

#### Example
```basic
' RemoveAll drops every item that the test picks and counts them
Dim words As New List(Of String)
words.Add("pear")
words.Add("fig")
words.Add("apple")
words.Add("kiwi")
Dim removed As Integer = words.RemoveAll(Function(w) Len(w) = 4)
Print "removed " & removed & ", left " & words.Count
Print "remaining: " & words(0) & " " & words(1)
```
```output
removed 2, left 2
remaining: fig apple
```

#### See also
[[List.Remove]] · [[List.Sort]] · [[lambdas]]

### List.RemoveAt {#cls-list-removeat}

Removes the item at an index. The items behind it move one index down.

#### Parameters
- *index* — the index of the item to remove, from 0 to `Count - 1`.

#### Errors
Runtime error 9 (Subscript out of range) when *index* is less than 0 or not less than `Count`.

#### Remarks
- `RemoveAt` removes the item at the index, while `Remove` removes the first item that is equal to a value.

#### Example
```basic
' RemoveAt takes out the item at an index; the others move up
Dim nums As New List(Of Integer)
nums.Add(1)
nums.Add(2)
nums.Add(3)
nums.RemoveAt(1)
For Each n As Integer In nums
    Print "item " & n
Next
```
```output
item 1
item 3
```

#### See also
[[List.Remove]] · [[List.Insert]] · [[List]]

### List.Sort {#cls-list-sort}

Sorts the items with a comparison function.

#### Parameters
- *compare* — a function that takes two items and returns an `Integer`. A negative result means that the first item comes
  before the second, 0 means that they are equal, and a positive result means that the first comes after the second.

#### Remarks
- The sort is stable: items that compare equal keep the order they had before the sort.
- The sort changes the list itself and returns nothing.
- A list with fewer than two items is not changed.

#### Example
```basic
' Sort orders the items by the comparison; equal lengths keep their order
Dim words As New List(Of String)
words.Add("pear")
words.Add("fig")
words.Add("apple")
words.Add("kiwi")
words.Sort(Function(p, q) Len(p) - Len(q))
For Each w As String In words
    Print w
Next
```
```output
fig
pear
kiwi
apple
```

#### See also
[[List.RemoveAll]] · [[List.ToArray]] · [[lambdas]]

### List.ToArray {#cls-list-toarray}

Copies the items into a new array.

#### Returns
An array of type *T* with the items in order. Its lower bound is 0, and its upper bound is `Count - 1`. An empty list gives
an empty array, with upper bound -1.

#### Remarks
- The array is a copy. Changing it does not change the list, and changing the list does not change the array.
- The arrays are described in [[arrays]].

#### Example
```basic
' ToArray gives a copy; changing the copy leaves the list alone
Dim nums As New List(Of Integer)
nums.Add(4)
nums.Add(7)
Dim arr() As Integer = nums.ToArray()
arr(0) = 99
Print "array: " & (UBound(arr) + 1) & " items, first " & arr(0)
Print "list still holds " & nums(0)
```
```output
array: 2 items, first 99
list still holds 4
```

#### See also
[[List.Sort]] · [[arrays]] · [[List]]

## LoadImage {#ref-loadimage}

{{signatures LoadImage}}

Loads an image file from the assets folder of the project and returns its handle. The program waits until the file is
loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/`, and it may name a subfolder, such as `assets/sprites/hero.png`.

#### Returns
An `Integer`: the handle of the image. Draw it with [[DrawImage]] or [[DrawSprite]], and free it with [[FreeImage]] when
you no longer need it.

#### Errors
- Runtime error 52 (Bad file name or number) when *path* does not start with `assets/`, or when a part of it starts with
  a dot or ends with a dot or a space.
- Runtime error 53 (File not found) when the file is missing or is not a picture that can be decoded.
- Runtime error 7 (Out of memory) when the program already holds 1024 images.

#### Remarks
- The handbook's examples read no image files. Its examples that need pictures make their own images with
  [[CreateImage]].
- A picture is loaded once. Load it before the frame loop, not in every frame.
- The images are described in [[images]].

#### Example
```basic runtime-error=53
' A missing file gives runtime error 53
Dim hero As Integer = LoadImage("assets/no-such-picture.png")
Print "loaded " & hero
```

A path that does not start with `assets/` gives runtime error 52:

```basic runtime-error=52
Dim hero As Integer = LoadImage("hero.png")
Print "loaded " & hero
```

#### See also
[[CreateImage]] · [[DrawImage]] · [[DrawSprite]] · [[FreeImage]] · [[images]]

## LoadSound {#ref-loadsound}

{{signatures LoadSound}}

Loads a sound file from the assets folder of the project and returns its handle. The program waits until the file is
loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/`, and it may name a subfolder, such as `assets/sounds/hit.wav`.

#### Returns
An `Integer`: the handle of the sound. Play it with [[PlaySound]], stop it with [[StopSound]], and free it with
[[FreeSound]] when you no longer need it.

#### Errors
- Runtime error 52 (Bad file name or number) when *path* does not start with `assets/`, or when a part of it starts with
  a dot or ends with a dot or a space.
- Runtime error 53 (File not found) when the file is missing or cannot be decoded.

#### Remarks
- The sound is loaded once. Load it before the game loop, and play it from there.
- The tones of [[Sound]] and [[Beep]] need no loaded sound.
- The sound system is described in [[sound]].

#### Example
```basic runtime-error=53
' A missing file gives runtime error 53
Dim hit As Integer = LoadSound("assets/no-such-sound.wav")
Print "loaded " & hit
```

#### See also
[[PlaySound]] · [[StopSound]] · [[FreeSound]] · [[sound]]

## Locate {#ref-locate}

{{signatures Locate}}

Moves the text cursor to a row and a column of the text screen. The next `Print` starts at that position.

#### Parameters
- *row* — the row, counted from 1 at the top. The value -1 keeps the current row.
- *col* — the column, counted from 1 at the left. The value -1 keeps the current column.

#### Errors
Runtime error 5 (Illegal function call) when *row* or *col* is outside the screen, and the cursor does not move. The
screen has 80 columns and 25 rows by default, and [[Width]] changes its size.

#### Remarks
- Both arguments are optional. `Locate 5` moves to row 5 and keeps the column, and `Locate , 10` moves to column 10 and
  keeps the row.
- The position matters on the text screen, but the text that `Print` writes to the output is the same wherever the
  cursor is.
- The screen is described in [[screen]].

#### Example
```basic
' Locate moves the cursor; the text is printed where the cursor is
Locate 3, 10
Print "here"
```
```output
here
```

A row outside the screen raises runtime error 5:

```basic runtime-error=5
Locate 0, 1
Print "never"
```

#### See also
[[Color]] · [[Width]] · [[Print]] · [[screen]]

## Log {#ref-log}

{{signatures Log}}

Returns the natural logarithm of *x*: the power to which *e* (about 2.71828) must be raised to give *x*.

#### Parameters
- *x* — a positive number, as a `Double`. An `Integer` argument is converted to `Double`.

#### Returns
A `Double`.

#### Errors
Runtime error 5 (Illegal function call) when *x* is 0, negative or not a number.

#### Remarks
- `Log(1)` is 0, and `Log` is the inverse of [[Exp]], up to rounding.
- For a logarithm to another base, divide by the logarithm of that base: `Log(x) / Log(10)` is the base-10 logarithm.

#### Example
```basic
' Log is the natural logarithm; Log(1) is 0
Print "Log(1) = " & Log(1)
Print "Log(10) to three places: " & Int(Log(10) * 1000) / 1000
Print "Log(Exp(3)) rounds to " & CInt(Log(Exp(3)))
```
```output
Log(1) = 0
Log(10) to three places: 2.302
Log(Exp(3)) rounds to 3
```

A value of zero has no logarithm:

```basic runtime-error=5
Print Log(0)
```

#### See also
[[Exp]] · [[Sqr]] · [[math]]

## Long {#ref-long}

*Type*

```syntax
Dim *name* As Long [= *value*]
```

A 64-bit whole number. Its values run from -9223372036854775808 to 9223372036854775807. A new `Long` variable starts as 0.

#### Remarks
- Arithmetic on `Long` values wraps around at the limits, as on `Integer` values, unless `Option Checked On` is in effect.
  With `Option Checked On`, an overflow raises runtime error 6 (Overflow).
- A whole-number literal that does not fit in an [[Integer]] is a `Long`, so `Dim big As Long = 3000000000` needs no
  other form.
- An arithmetic operation that mixes `Integer` and `Long` values uses `Long`.
- [[CLng]] converts a value to `Long` and rounds half to even. A value outside the range of `Long` raises runtime error
  6 (Overflow).

#### Example
```basic
' A Long holds values beyond the Integer range
Dim big As Long = 3000000000
Print "double: " & big * 2
Print "as Integer: " & CInt(big / 1000)
```
```output
double: 6000000000
as Integer: 3000000
```

#### See also
[[Integer]] · [[Double]] · [[CLng]] · [[types]]

## Loop {#ref-loop}

*Keyword*

```syntax
Do {While | Until} *condition*
    *statements*
Loop

Do
    *statements*
Loop {While | Until} *condition*
```

Ends a `Do` block. The `Loop` line may hold the condition that decides whether the block repeats, and a `Loop` without
a condition makes the block repeat until an `Exit Do` leaves it.

#### Remarks
- A condition may stand at the `Do` or at the `Loop`, but not at both. A second condition is compile error WB1016.
- `Loop While` and `Loop Until` test after each pass, so the body runs at least once. `Do While` and `Do Until` test
  before each pass, so it may not run at all.
- A `Loop` that does not close a `Do` is compile error WB1014. A `Do` without a `Loop` is compile error WB1013.
- The loops are described in [[loops]].

#### Errors
- Compile error WB1016 when a `Do` loop has a condition at both ends.
- Compile error WB1013 when a `Do` has no matching `Loop`.
- Compile error WB1014 when a `Loop` has no open `Do`.

#### Example
```basic
' The test after Loop runs at the bottom, so the body always runs once
Dim n As Integer
Do
    n += 1
    Print "pass " & n
Loop Until n = 3
```
```output
pass 1
pass 2
pass 3
```

#### See also
[[Do]] · [[Exit]] · [[Continue]] · [[loops]]

## LTrim {#ref-ltrim}

{{signatures LTrim}}

Returns the text without its leading spaces. `LTrim$` is the same builtin.

#### Parameters
- *s* — the text to trim.

#### Returns
A `String`: *s* without the spaces at its start. A text of spaces only gives the empty string.

#### Errors
None.

#### Remarks
- Only the space character (code 32) is removed. Tabs and other whitespace stay.
- The trailing spaces at the end stay. [[RTrim]] removes them, and [[Trim]] removes both kinds.

#### Example
```basic
' LTrim removes the spaces at the start only
Dim padded As String = "   WasBas   "
Print "[" & LTrim(padded) & "]"
Print "[" & Trim(padded) & "]"
```
```output
[WasBas   ]
[WasBas]
```

#### See also
[[RTrim]] · [[Trim]] · [[Len]] · [[strings]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference l, LBound to LTrim" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-12: Reference M, Map to MyBase

**Files:**
- Create: `documentation/wasbas-manual/en/ref/m.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference M**

File: `documentation/wasbas-manual/en/ref/m.md`
`````markdown
---
id: reference-m
title: Map to MyBase
summary: The Map class and the builtins and keywords from Max to MyBase, with their forms, rules and examples.
---

This part of the reference covers every builtin, keyword and prelude class whose name starts with M. Each entry gives
the form, the rules and an example. The members of `Map` have their own entries under the class.

## Map {#cls-map}

*Type*

```syntax
Dim name As New Map(Of K, V)
name(key) = value
```

A `Map(Of K, V)` stores one value of type `V` for each key of type `K`. It is a prelude class, so it needs no import.
Writing a value for a key that is already in the map replaces the old value and does not add a second entry. Reading a
key that is not in the map raises runtime error 9 (Subscript out of range), so check with [[Map.ContainsKey]] or read
with [[Map.GetOrDefault]] when the key may be missing. The chapter [[collections]] shows maps in use, and [[generics]]
explains the `Of` type parameters.

#### Remarks
- The key type `K` must be a number (`Integer`, `Long`, `Single` or `Double`), a `Boolean`, a `String` or an enum.
  Two keys are the same when they are equal, and `"A"` and `"a"` are two different keys.
- The map keeps its entries in insertion order. A key that is replaced keeps its place, and a key that is removed and
  added again moves to the end. [[Map.Keys]] and [[Map.Values]] return the entries in this order.
- `Count` is the number of entries. [[Map.Clear]] removes all of them.
- The average cost of [[Map.Item]], [[Map.ContainsKey]], [[Map.GetOrDefault]] and [[Map.Remove]] does not grow with the
  number of entries. [[Map.Keys]], [[Map.Values]] and `For Each` over them take time that grows with the number of
  entries, because each call builds a new list.
- A new map has room for 8 entries before it needs more storage.
- To visit the entries, walk [[Map.Keys]] or [[Map.Values]] with `For Each`, as the example of [[Map.Keys]] shows. A `For
  Each` over the map itself uses its `Item` property with the loop index, so it does not visit the entries by their keys.

#### Example
```basic
' A map from a name to a score: each key is stored once
Dim scores As New Map(Of String, Integer)
scores("Ada") = 90
scores("Linus") = 75
scores("Ada") = 95
Print "Ada: " & scores("Ada")
Print "entries: " & scores.Count
Print "Grace is listed: " & scores.ContainsKey("Grace")
```
```output
Ada: 95
entries: 2
Grace is listed: False
```

#### See also
[[collections]] · [[generics]] · [[List]] · [[Set]] · [[Queue]] · [[Stack]] · [[Map.New]] · [[Map.Item]] · [[Map.Keys]]

### Map.New {#cls-map-new}

```syntax
Dim name As New Map(Of K, V)
```

Creates an empty map. The constructor takes no arguments.

#### Parameters
None. The type parameters *K* and *V* are given in the `Of` list of the declaration, as in `New Map(Of String, Integer)`.

#### Errors
None.

#### Remarks
- A new map has no entries, so `Count` is 0 and every key is missing.
- Use `Dim name As New Map(Of K, V)`, which creates the map at the declaration. A variable that is only declared as
  `Dim name As Map(Of K, V)` holds `Nothing` until you assign a map to it.

#### Example
```basic
' A new map is empty until the program adds an entry
Dim capitals As New Map(Of String, String)
Print "entries at the start: " & capitals.Count
capitals("France") = "Paris"
Print "entries after one add: " & capitals.Count
```
```output
entries at the start: 0
entries after one add: 1
```

#### See also
[[Map]] · [[Map.Clear]] · [[classes]]

### Map.Clear {#cls-map-clear}

```syntax
name.Clear()
```

Removes every entry of the map.

#### Parameters
None.

#### Errors
None.

#### Remarks
- After `Clear`, `Count` is 0 and every key is missing. The map can be used again at once.
- `Keys()` and `Values()` return empty lists after `Clear`.

#### Example
```basic
' Clear empties the map; the keys are gone, and the map is still usable
Dim seen As New Map(Of String, Boolean)
seen("door") = True
seen("window") = True
seen.Clear()
Print "entries: " & seen.Count
Print "door is known: " & seen.ContainsKey("door")
seen("roof") = True
Print "entries after an add: " & seen.Count
```
```output
entries: 0
door is known: False
entries after an add: 1
```

#### See also
[[Map]] · [[Map.Count]] · [[Map.Keys]]

### Map.ContainsKey {#cls-map-containskey}

```syntax
name.ContainsKey(key)
```

Tells whether the map has an entry for *key*.

#### Parameters
- *key* — a value of the key type `K`.

#### Returns
A `Boolean`: `True` when the key has an entry, even when its value is 0 or an empty string, and `False` otherwise.

#### Errors
None.

#### Remarks
- `ContainsKey` does not add the key and does not change the map.
- Use it before `name(key)` when the key may be missing, because reading a missing key raises runtime error 9.

#### Example
```basic
' An entry with the value 0 is still an entry
Dim counts As New Map(Of String, Integer)
counts("apples") = 0
Print "apples: " & counts.ContainsKey("apples")
Print "pears: " & counts.ContainsKey("pears")
```
```output
apples: True
pears: False
```

#### See also
[[Map]] · [[Map.GetOrDefault]] · [[Map.Item]] · [[Map.Remove]]

### Map.Count {#cls-map-count}

```syntax
name.Count
```

A read-only `Integer` property with the number of entries in the map.

#### Parameters
None. `Count` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- `Count` changes when an entry is added, removed or cleared. Adding a key that is already there does not change it.
- [[Map.Keys]] and [[Map.Values]] give one list entry for each `Count`, so the lists and the count always agree.

#### Example
```basic
' Count follows the number of distinct keys, not the number of writes
Dim hits As New Map(Of String, Integer)
hits("home") = 1
hits("home") = 2
hits("about") = 1
Print "distinct pages: " & hits.Count
```
```output
distinct pages: 2
```

#### See also
[[Map]] · [[Map.Clear]] · [[Map.Keys]] · [[Queue.Count]]

### Map.GetOrDefault {#cls-map-getordefault}

```syntax
name.GetOrDefault(key, fallback)
```

Returns the value stored for *key*, or *fallback* when the map has no entry for it.

#### Parameters
- *key* — the key to look up, of type `K`.
- *fallback* — the value to return when the key is missing, of type `V`.

#### Returns
A value of type `V`: the stored value, or *fallback*.

#### Errors
None. A missing key does not raise an error.

#### Remarks
- `GetOrDefault` does not add the key. The map is unchanged after the call.
- Unlike `name(key)`, which raises runtime error 9 for a missing key, this method is the safe way to read a value that may
  be missing.

#### Example
```basic
' GetOrDefault reads a price, or a fallback for a missing one
Dim prices As New Map(Of String, Double)
prices("tea") = 2.5
Print "tea: " & prices.GetOrDefault("tea", 0)
Print "coffee: " & prices.GetOrDefault("coffee", 3)
Print "entries: " & prices.Count
```
```output
tea: 2.5
coffee: 3
entries: 1
```

#### See also
[[Map]] · [[Map.ContainsKey]] · [[Map.Item]]

### Map.Item {#cls-map-item}

```syntax
name(key)
name(key) = value
```

The default property of the map. `name(key)` reads the value for *key*, and `name(key) = value` stores one.

#### Parameters
- *key* — the key of type `K`.
- *value* — the value of type `V` to store. Assigning to a key that is already there replaces its value.

#### Returns
Reading gives the value of type `V` that is stored for *key*.

#### Errors
- Runtime error 9 (Subscript out of range) when *key* has no entry and the map is read. Writing a missing key adds it and
  raises no error.

#### Remarks
- Writing `name(key) = value` adds the entry when the key is new and replaces the value when it is not. Compound
  assignments such as `name(key) += 1` read and write the value in one statement.

#### Example
```basic
' Writing adds or replaces; reading a missing key is runtime error 9
Dim stock As New Map(Of String, Integer)
stock("apple") = 3
stock("apple") += 2
Print "apples: " & stock("apple")
Try
    Print "pears: " & stock("pear")
Catch e As RuntimeError
    Print "error " & e.Number & ": " & e.Message
End Try
```
```output
apples: 5
error 9: Subscript out of range
```

#### See also
[[Map]] · [[Map.GetOrDefault]] · [[Map.ContainsKey]] · [[RuntimeError]] · [[exceptions]]

### Map.Keys {#cls-map-keys}

```syntax
name.Keys()
```

Returns a list of all keys of the map, in insertion order.

#### Parameters
None.

#### Returns
A new `List(Of K)` that holds the keys of the map at the time of the call.

#### Errors
None.

#### Remarks
- The list is a copy. Adding to it or removing from it does not change the map, and a later change to the map does not
  change the list.
- An empty map gives an empty list.
- Keys are listed in the order in which they were added, as [[Map]] describes. A replaced key keeps its place.
- A `For Each` loop over the list visits each key once. Use it to walk a map.

#### Example
```basic
' Walk a map through its keys; a replaced key keeps its place
Dim ages As New Map(Of String, Integer)
ages("Ada") = 36
ages("Alan") = 41
ages("Ada") = 37
For Each name As String In ages.Keys()
    Print name & " is " & ages(name)
Next
```
```output
Ada is 37
Alan is 41
```

#### See also
[[Map]] · [[Map.Values]] · [[For|For Each]] · [[collections]]

### Map.Remove {#cls-map-remove}

```syntax
name.Remove(key)
```

Removes the entry for *key* and tells whether there was one.

#### Parameters
- *key* — the key of type `K` to remove.

#### Returns
A `Boolean`: `True` when the entry existed and was removed, and `False` when the key was not in the map.

#### Errors
None. Removing a missing key is not an error.

#### Remarks
- After `Remove`, the key is missing, so reading it raises runtime error 9 and `ContainsKey` gives `False`.
- A removed key that is added again goes to the end of the insertion order.

#### Example
```basic
' Remove reports whether the key was there
Dim roles As New Map(Of String, String)
roles("ann") = "editor"
Print "first remove: " & roles.Remove("ann")
Print "second remove: " & roles.Remove("ann")
Print "entries: " & roles.Count
```
```output
first remove: True
second remove: False
entries: 0
```

#### See also
[[Map]] · [[Map.ContainsKey]] · [[Map.Clear]]

### Map.Values {#cls-map-values}

```syntax
name.Values()
```

Returns a list of all values of the map, in the same order as [[Map.Keys]].

#### Parameters
None.

#### Returns
A new `List(Of V)` that holds the values of the map at the time of the call.

#### Errors
None.

#### Remarks
- The list is a copy, as for `Keys()`. Changing it does not change the map.
- Position *i* of `Values()` belongs to position *i* of `Keys()`, so the two lists can be read together.

#### Example
```basic
' Keys and Values are in the same order, so they pair up by position
Dim pets As New Map(Of Integer, String)
pets(3) = "cat"
pets(1) = "dog"
Dim keys As List(Of Integer) = pets.Keys()
Dim names As List(Of String) = pets.Values()
Dim i As Integer
For i = 0 To names.Count - 1
    Print "key " & keys(i) & ": " & names(i)
Next
```
```output
key 3: cat
key 1: dog
```

#### See also
[[Map]] · [[Map.Keys]] · [[List]]

## Max {#ref-max}

{{signatures Max}}

Returns the larger of two numbers.

#### Parameters
- *a*, *b* — the two numbers to compare. They must be numbers: `Integer`, `Long`, `Single` or `Double`. `Max` is
  overloaded for each of these types, so both arguments should have the same type. For different types, convert one of
  them first, for example with `CDbl`.

#### Returns
The larger of *a* and *b*, with the type of the overload that the call uses. When both are equal, the value is the same
either way.

#### Errors
None at run time. A call with a `String` or a `Boolean` argument is a compile error WB2011, because no overload of `Max`
accepts it.

#### Remarks
- `Min` gives the smaller value, and the two are often used together to keep a value inside a range, as the example shows.
- `Max` compares the values and does not change them.

#### Example
```basic
' Min and Max keep a value between 0 and 100
Dim score As Integer = 130
Dim low As Integer = -5
Print "clamped high: " & Min(Max(score, 0), 100)
Print "clamped low: " & Min(Max(low, 0), 100)
Print "larger: " & Max(3, 7)
```
```output
clamped high: 100
clamped low: 0
larger: 7
```

#### See also
[[Min]] · [[Abs]] · [[math]]

## Me {#ref-me}

*Keyword*

```syntax
Me
Me.name
```

Inside a method, a property or a constructor of a class or TYPE, `Me` is the object that the member was called on.

#### Remarks
- `Me.name` reads or writes a member of the current object. Use it when a parameter or a local variable has the same name
  as a field, so that the field is the one you mean. Names are not case-sensitive, so `Count` and `count` are the same
  name, and `Me.Count` always means the field.
- `Me` is a reference to the object, not a copy. Returning `Me` lets a caller chain calls, and the caller then holds the
  same object.
- `Me` exists only inside an instance member. Used outside one, for example in a `Shared` member or in a procedure that is
  not a member, it is compile error WB2209.

#### Example
```basic
' Methods use fields through Me and return Me, so the result is the same object
Class Counter
    Public Count As Integer
    Function Add(n As Integer) As Counter
        Me.Count = Me.Count + n
        Return Me
    End Function
End Class
Dim c As New Counter
Dim same As Counter = c.Add(2).Add(3)
Print "count: " & c.Count
Print "same object: " & (same Is c)
```
```output
count: 5
same object: True
```

> [!QBASIC]
> QBasic has no classes and no `Me`. Visual Basic .NET has `Me` with the same meaning as in this entry.

#### See also
[[MyBase]] · [[classes]] · [[Nothing]] · [[WB2209]]

## Mid {#ref-mid}

{{signatures Mid}}

Returns the part of *s* that starts at position *start*, optionally *length* characters long. `Mid$` is an alias of
`Mid` and does the same work.

#### Parameters
- *s* — the string to cut.
- *start* — the position of the first character to return, counted from 1. Position 1 is the first character.
- *length* — the number of characters to return, as an `Integer`. Leave it out to get all characters from *start* to the
  end of *s*.

#### Returns
A `String`. It is empty when *start* is past the end of *s*, or when *length* is 0.

#### Errors
- Runtime error 5 (Illegal function call) when *start* is less than 1, or when *length* is negative.

#### Remarks
- Positions and lengths count UTF-16 code units, the same units that [[Len]] counts. A character outside the Basic
  Multilingual Plane takes two units.
- When *start* plus *length* goes past the end of *s*, the result stops at the end. That is not an error.
- `Mid` is a function. It cannot be the target of an assignment, so `Mid(s, 2, 1) = "x"` is not valid. Build a new string
  from [[Left]], `Mid` and `&` instead.
- [[strings]] describes the string functions together, and [[Right]] gives the characters at the end of a string.

#### Example
```basic
' Mid takes a part of a string; the length is optional
Dim word As String = "WasBas"
Print "[" & Mid(word, 1, 3) & "]"
Print "[" & Mid(word, 4) & "]"
Print "[" & Mid(word, 10) & "]"
```
```output
[Was]
[Bas]
[]
```

```basic runtime-error=5
' A start position of 0 is below the first position
Dim text As String = "abc"
Dim start As Integer = 0
Print Mid(text, start)
```

#### See also
[[Right]] · [[Left]] · [[InStr]] · [[Len]] · [[strings]]

## Millisecs {#ref-millisecs}

{{signatures Millisecs}}

Returns the number of milliseconds since the program started.

#### Parameters
None. Write it with empty parentheses, as `Millisecs()`.

#### Returns
An `Integer`, the milliseconds since the start of the program.

#### Errors
None.

#### Remarks
- Subtract two readings to measure a time: `Millisecs() - start` is the time that passed since `start` was read.
- The value is an `Integer`, so it wraps around after about 24.9 days, which is 2 to the power 31 milliseconds.
- [[Timer]] gives the time of day in seconds, and [[DeltaTime]] gives the length of the last frame. Use `Millisecs` for
  elapsed time within one run.

#### Example
```basic
' The clock is never negative, and each reading is in milliseconds
Dim start As Integer = Millisecs()
Print "clock is not negative: " & (start >= 0)
Print "reading is an Integer: " & (Millisecs() >= start)
```
```output
clock is not negative: True
reading is an Integer: True
```

#### See also
[[Timer]] · [[DeltaTime]] · [[Flip]] · [[time]]

## Min {#ref-min}

{{signatures Min}}

Returns the smaller of two numbers.

#### Parameters
- *a*, *b* — the two numbers to compare. They must be numbers: `Integer`, `Long`, `Single` or `Double`. `Min` is
  overloaded for each of these types, so both arguments should have the same type. For different types, convert one of
  them first, for example with `CDbl`.

#### Returns
The smaller of *a* and *b*, with the type of the overload that the call uses.

#### Errors
None at run time. A call with a `String` or a `Boolean` argument is a compile error WB2011, because no overload of `Min`
accepts it.

#### Remarks
- `Min` and [[Max]] are the usual pair for a range check. The example in [[Max]] keeps a value between two limits.
- `Min` compares the values and does not change them.

#### Example
```basic
' Min picks the smaller price of two shops
Dim shopA As Double = 4.5
Dim shopB As Double = 3.75
Print "cheapest: " & Min(shopA, shopB)
Print "fewer items: " & Min(12, 9)
```
```output
cheapest: 3.75
fewer items: 9
```

#### See also
[[Max]] · [[Abs]] · [[math]]

## Mod {#ref-mod}

*Operator*

```syntax
dividend Mod divisor
```

Gives the remainder that is left when *dividend* is divided by *divisor*. It is the partner of the integer division `\`.

#### Parameters
- *dividend* — the number that is divided, a numeric value.
- *divisor* — the number that divides, a numeric value. It must not be 0.

#### Returns
A number. It is an `Integer` when both operands are `Integer`. In every other case both operands are converted to `Long`
first, and the result is a `Long`.

#### Errors
- Runtime error 11 (Division by zero) when *divisor* is 0. This is the same for `Integer` and `Long` operands.

#### Remarks
- The division truncates toward zero, and the remainder takes the sign of the *dividend*: `-17 Mod 5` is -2, and
  `17 Mod -5` is 2.
- For every pair of whole numbers, `a \ b * b + a Mod b` gives `a` again.
- Parentheses make the order plain, as in `(a + b) Mod 10`.
- `Mod` can be overloaded for a class or a `TYPE` with an `Operator Mod` member. See [[Operator]].
- [[operators]] lists the precedence of all operators.

#### Example
```basic
' Mod gives the remainder; its sign follows the first operand
Print "17 Mod 5 = " & (17 Mod 5)
Print "-17 Mod 5 = " & (-17 Mod 5)
Print "17 Mod -5 = " & (17 Mod -5)
Print "17 \ 5 = " & (17 \ 5)
```
```output
17 Mod 5 = 2
-17 Mod 5 = -2
17 Mod -5 = 2
17 \ 5 = 3
```

```basic runtime-error=11
' A zero divisor is a division by zero, also for Long numbers
Dim a As Long = 7
Dim b As Long = 0
Print a Mod b
```

#### See also
[[Operator]] · [[Fix]] · [[Int]] · [[operators]] · [[WB2102]]

## MouseDown {#ref-mousedown}

{{signatures MouseDown}}

Returns `True` while a mouse button is held down.

#### Parameters
- *button* — the button to test: 1 for the left button, 2 for the right button and 3 for the middle button. A number
  outside 1 to 3 gives `False`.

#### Returns
A `Boolean`: `True` while the button is down, and `False` when it is up.

#### Errors
None.

#### Remarks
- `MouseDown` reports the state now. To react to each press once, use [[MouseHit]].
- In a run without a pointer, such as the handbook's checks, every button is up, so `MouseDown` gives `False`.
- The mouse and the keyboard are described in [[input-devices]], with [[KeyDown]] for the keys.

#### Example
```basic
' A headless run has no pointer, so no button is held
If MouseDown(1) Then
    Print "left button down"
Else
    Print "left button up"
End If
```
```output
left button up
```

#### See also
[[MouseHit]] · [[MouseX]] · [[MouseY]] · [[MouseZ]] · [[input-devices]]

## MouseHit {#ref-mousehit}

{{signatures MouseHit}}

Returns `True` once for each press of a mouse button, since the last `MouseHit` for that button.

#### Parameters
- *button* — the button to test: 1 for the left, 2 for the right and 3 for the middle button. A number outside 1 to 3 gives
  `False`.

#### Returns
A `Boolean`: `True` when the button was pressed since the last call for it, and `False` otherwise.

#### Errors
None.

#### Remarks
- Each button has its own flag. A call for the left button clears only the left button's flag, so the right button's press
  is still reported by the next call for it.
- A press that happens between two calls is reported by the next call, and only by that call.
- Use `MouseHit` in a game loop for one-off actions such as firing, and [[MouseDown]] for an action that lasts while the
  button is held.
- In a run without a pointer, `MouseHit` always gives `False`.

#### Example
```basic
' No press happens in a headless run, so MouseHit stays False
Print "press seen: " & MouseHit(1)
```
```output
press seen: False
```

#### See also
[[MouseDown]] · [[MouseX]] · [[KeyHit]] · [[input-devices]]

## MouseX {#ref-mousex}

{{signatures MouseX}}

Returns the x position of the mouse pointer, in screen pixels.

#### Parameters
None. Write it with empty parentheses, as `MouseX()`.

#### Returns
An `Integer`: the distance of the pointer from the left edge of the screen, in pixels.

#### Errors
None.

#### Remarks
- The position uses the same pixels as the drawing commands, such as [[PSet]] and [[Circle]], so a value from `MouseX()`
  can be passed to them as it is.
- In a run without a pointer, such as the handbook's checks, `MouseX()` is 0.
- [[MouseY]] gives the y position. The two are read together to find where the pointer is.

#### Example
```basic
' The pointer position in a run without a pointer
Print "pointer x: " & MouseX()
Print "pointer y: " & MouseY()
```
```output
pointer x: 0
pointer y: 0
```

#### See also
[[MouseY]] · [[MouseDown]] · [[MouseHit]] · [[MouseZ]] · [[input-devices]]

## MouseY {#ref-mousey}

{{signatures MouseY}}

Returns the y position of the mouse pointer, in screen pixels.

#### Parameters
None. Write it with empty parentheses, as `MouseY()`.

#### Returns
An `Integer`: the distance of the pointer from the top edge of the screen, in pixels.

#### Errors
None.

#### Remarks
- The position uses the same pixels as the drawing commands, as described for [[MouseX]].
- In a run without a pointer, such as the handbook's checks, `MouseY()` is 0.

#### Example
```basic
' A position is one x and one y value, both in pixels
Dim px As Integer = MouseX()
Dim py As Integer = MouseY()
Print "pointer at " & px & ", " & py
```
```output
pointer at 0, 0
```

#### See also
[[MouseX]] · [[MouseZ]] · [[MouseDown]] · [[input-devices]]

## MouseZ {#ref-mousez}

{{signatures MouseZ}}

Returns the total of the mouse wheel steps. Each step down adds 1, and each step up subtracts 1.

#### Parameters
None. Write it with empty parentheses, as `MouseZ()`.

#### Returns
An `Integer`: the running total of the wheel steps since the start of the program.

#### Errors
None.

#### Remarks
- `MouseZ` is a running total, not the change since the last call. A program that wants the change keeps the last value and
  subtracts it from the new one.
- A wheel movement is counted in steps, one for each wheel event, and the direction gives the sign.
- In a run without a wheel, such as the handbook's checks, the value stays at 0.

#### Example
```basic
' Keep the last reading to get the change since the last frame
Dim last As Integer = 0
Dim now As Integer = MouseZ()
Print "wheel steps since last reading: " & (now - last)
```
```output
wheel steps since last reading: 0
```

#### See also
[[MouseX]] · [[MouseY]] · [[MouseDown]] · [[input-devices]]

## MyBase {#ref-mybase}

*Keyword*

```syntax
MyBase.New([arguments])
MyBase.name([arguments])
```

Refers to the base class of the class in which it is written. `MyBase.New` runs the constructor of the base class, and
`MyBase.name` calls the version of a method or property in the base class.

#### Parameters
- *arguments* — the arguments of the base constructor or method, as in an ordinary call.

#### Errors
- Compile error WB2210 when `MyBase.New` is not the first statement of a constructor.
- Compile error WB2211 when the base class has no constructor without parameters, and the constructor of the derived
  class does not call `MyBase.New` first.
- Compile error WB2221 when `MyBase.name` names a `MustOverride` member, which has no body to call.

#### Remarks
- Use `MyBase.New` to pass the arguments that the base constructor needs, as in `MyBase.New(n)`. It must come before any
  other statement of the constructor.
- `MyBase.name` runs the base version of an `Overridable` method that the derived class replaces with `Overrides`. It
  is how a replaced method can still use the original result.
- [[inheritance]] describes classes that inherit from other classes, and [[Me]] names the current object.

#### Example
```basic
' The derived class calls the base constructor and the base method
Class Animal
    Public Name As String
    Sub New(n As String)
        Name = n
    End Sub
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class
Class Dog
    Inherits Animal
    Sub New(n As String)
        MyBase.New(n)
    End Sub
    Overrides Function Noise() As String
        Return "woof, and " & MyBase.Noise()
    End Function
End Class
Dim pet As New Dog("Rex")
Print pet.Name & " says " & pet.Noise()
```
```output
Rex says woof, and ...
```

#### See also
[[Me]] · [[classes]] · [[inheritance]] · [[WB2210]] · [[WB2211]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference m, Map to MyBase" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-13: Reference N, New to Nothing

**Files:**
- Create: `documentation/wasbas-manual/en/ref/n.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference N**

File: `documentation/wasbas-manual/en/ref/n.md`
`````markdown
---
id: reference-n
title: New to Nothing
summary: The keywords New, Next, Not and Nothing, with their forms, rules and examples.
---

This part of the reference covers every keyword whose name starts with N. Each entry gives the form, the rules and an
example. `New` creates objects, `Next` ends a loop, `Not` reverses a value and `Nothing` is the empty reference.

## New {#ref-new}

*Keyword*

```syntax
New *ClassName*[(Of *T*, ...)][(*arguments*)]
Dim *name* As New *ClassName*[(Of *T*, ...)][(*arguments*)]
Sub New([*parameters*])
```

Creates an object of a class and gives a reference to it. In a class, `Sub New` declares the constructor, which runs
each time an object is created. `Dim name As New` creates the object at the declaration, so the variable never holds
`Nothing`.

#### Parameters
- *ClassName* — the class to create. The class must not be `MustInherit`.
- *T* — the type arguments of a generic class, such as `String` and `Integer` in `Map(Of String, Integer)`.
- *arguments* — the arguments of the constructor. They are matched to the parameters as in any procedure call, by
  position or by name.

#### Returns
A reference to the new object, of the class type. Every variable that receives the reference refers to the same object.

#### Errors
- Compile error WB2205 when the class is `MustInherit`. Such a class can only be a base class.
- Compile error WB2010 or WB2011 when the arguments match no constructor of the class.

#### Remarks
- A variable holds a reference, not a copy. Assigning one object variable to another makes both refer to the same object,
  and a change through one is seen through the other. The example shows it.
- A class without a `Sub New` has a constructor with no parameters, so `New Name` with no arguments creates it.
- `Dim name As Name` declares a variable that holds `Nothing` until it gets an object, for example from `New`.
- The constructor of a derived class begins with `MyBase.New` ([[MyBase]]), and `Me` ([[Me]]) is the new object inside it.
- Generic classes take their type arguments in the `Of` list, as [[Map]] and [[Queue]] show. [[generics]] explains them.
- [[classes]] describes classes and their constructors.

#### Example
```basic
' Two variables can refer to one object
Class Robot
    Public Name As String
    Sub New(n As String)
        Name = n
    End Sub
End Class
Dim first As New Robot("R2")
Dim second As Robot = New Robot("C3P")
Dim same As Robot = first
same.Name = "R2-D2"
Print first.Name & " and " & second.Name
Print "same object: " & (same Is first)
```
```output
R2-D2 and C3P
same object: True
```

```basic error=WB2205
' A MustInherit class is only a base for other classes
MustInherit Class Shape
    MustOverride Function Area() As Double
End Class
Dim s As New Shape
```

> [!QBASIC]
> QBasic has no classes, so it has no `New` for objects. Visual Basic .NET creates objects with `New` in the same way as
> WasBas.

#### See also
[[Nothing]] · [[Me]] · [[MyBase]] · [[classes]] · [[generics]] · [[WB2205]]

## Next {#ref-next}

*Keyword*

```syntax
For *counter* = *start* To *end* [Step *step*]
    *statements*
Next [*counter*]

For Each *item* [As *type*] In *source*
    *statements*
Next [*item*]
```

Ends the body of a `For` or `For Each` loop. The statement goes back to the loop, which takes the next value or ends the
loop when no value is left. The loop itself is described at [[For]].

#### Parameters
- *counter*, *item* — optional. The name of the loop's counter or element variable. When it is written, it must be the
  name of the innermost loop's variable.

#### Errors
- Compile error WB1015 when the name after `Next` is not the name of the loop variable: `'Next col' does not match 'For row'`.
- Compile error WB1014 when `Next` stands where no `For` is open, for example after the end of the loop: `'Next' has no
  matching 'For'`.

#### Remarks
- Every `For` and `For Each` needs exactly one `Next`. A `Next` closes the innermost loop that is open.
- The name after `Next` is optional. Writing it helps a reader of a long loop, and the compiler checks it.
- `Next` does not change the variable by itself: the step is added to the counter, and the test runs again, as
  described at [[For]].
- `Next` is not used for `While` or `Do` loops, which end with their own closing words. [[loops]] describes them.

#### Example
```basic
' Next names the loop's counter, and the compiler checks the name
Dim row As Integer
Dim text As String
For row = 1 To 3
    text = text & row
Next row
Print text
Dim words() As String = {"red", "green"}
Dim word As String
For Each word In words
    Print word & "!"
Next word
```
```output
123
red!
green!
```

```basic error=WB1015
' The name after Next must be the name of the counter
Dim row As Integer
Dim col As Integer
For row = 1 To 3
    Print row
Next col
```

```basic error=WB1014
' Next without a For in front of it
Dim n As Integer
n = 5
Next
```

#### See also
[[For]] · [[loops]] · [[WB1014]] · [[WB1015]]

## Not {#ref-not}

*Operator*

```syntax
Not *operand*
```

Reverses a Boolean value, or flips every bit of a whole number.

#### Parameters
- *operand* — a `Boolean`, an `Integer` or a `Long`.

#### Returns
For a `Boolean`, the opposite value: `Not True` is `False`, and `Not False` is `True`. For an `Integer` or a `Long`, the
bitwise complement of the same type. Each bit is flipped, so `Not x` is the same as `-x - 1`.

#### Errors
- Compile error WB2103 when the operand is a `Double`, a `Single` or a `String`, because `Not` is not defined for it.

#### Remarks
- `Not` binds more loosely than the comparisons, so `Not 3 > 5` means `Not (3 > 5)`. Write parentheses when the
  comparison is the operand, to make the order plain.
- `Not` binds more tightly than `And`, `Or` and `Xor`, so `Not a And b` means `(Not a) And b`.
- When `Not` follows another operator, put it in parentheses to make the order plain, as in `"text " & (Not ready)`.
- A class or `TYPE` can define its own `Not` with `Operator Not`. See [[Operator]].
- [[operators]] gives the precedence of all operators.

#### Example
```basic
' Not reverses a Boolean; on a whole number it flips every bit
Dim ready As Boolean = False
Print "not ready: " & (Not ready)
Print "Not 3 > 5: " & (Not 3 > 5)
Print "Not 12 = " & (Not 12)
Print "-12 - 1 = " & (-12 - 1)
```
```output
not ready: True
Not 3 > 5: True
Not 12 = -13
-12 - 1 = -13
```

#### See also
[[And]] · [[Or]] · [[Xor]] · [[Operator]] · [[operators]] · [[WB2103]]

## Nothing {#ref-nothing}

*Keyword*

```syntax
Nothing
```

The empty reference. A variable of a class, interface or function type holds `Nothing` when it holds no object or
function.

#### Remarks
- A variable of a class type, an interface type or a function type starts as `Nothing`. Assign an object or a function
  to it to give it a value, and assign `Nothing` to drop the reference.
- Compare a reference with `Is`: `If b Is Nothing Then` is true when `b` holds no object.
- Using a member of `Nothing`, such as a field, a method or a property, raises runtime error 91 (Object variable not
  set).
- [[New]] creates an object, so a variable that has been given `New` is no longer `Nothing`.

#### Example
```basic
' A reference starts as Nothing, holds an object, and is cleared again
Class Box
    Public Size As Integer
End Class
Dim b As Box
Print "starts as Nothing: " & (b Is Nothing)
b = New Box
b.Size = 4
Print "now Nothing: " & (b Is Nothing) & ", size " & b.Size
b = Nothing
Print "after Nothing: " & (b Is Nothing)
```
```output
starts as Nothing: True
now Nothing: False, size 4
after Nothing: True
```

```basic runtime-error=91
' A member of Nothing raises runtime error 91
Class Box
    Public Size As Integer
End Class
Dim b As Box
Print b.Size
```

#### See also
[[New]] · [[Is]] · [[classes]] · [[runtime-errors]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference n, New to Nothing" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-14: Reference O, On to OrElse

**Files:**
- Create: `documentation/wasbas-manual/en/ref/o.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference O**

File: `documentation/wasbas-manual/en/ref/o.md`
`````markdown
---
id: reference-o
title: On to OrElse
summary: The keywords and operators from On to OrElse, with their forms, rules and examples. On and GoSub are not supported.
---

This part of the reference covers every keyword and operator whose name starts with O. `On ... GoTo` and `On ... GoSub`
are not supported in WasBas, and the entry explains what the compiler says. `Operator` declares an operator for a class,
`Option` sets the compile-time rules for a file, and `Optional` marks a parameter that may be left out. `Or` and `OrElse`
combine values, with `OrElse` stopping early.

## On {#ref-on}

*Keyword*

```syntax
On *expression* GoTo *label*[, *label*...]
On *expression* GoSub *label*[, *label*...]
```

`On ... GoTo` and `On ... GoSub` choose one line label from a list, by the value of an expression. WasBas does not support
them. Writing either form is compile error WB4001 in every program.

#### Parameters
- *expression* — the number that would pick the label.
- *label* — the line label to jump to or call.

#### Errors
- Compile error WB4001 with the feature name `On ... GoTo` or `On ... GoSub`. The message reads `'{feature}' is not
  supported in this version of WasBas`.

#### Remarks
- `On` is not a block, so there is no `End On`.
- To choose one of several actions, use [[Select|Select Case]]. It takes the same number and is clearer to read:
  `Select Case choice` with `Case 1`, `Case 2` and so on.
- `GoSub` is not supported either, so there is no `Return` that goes back to a caller in the old style. Use a `Sub` or a
  `Function` and a call to it. [[GoSub]] and [[Return]] describe the two forms.
- [[GoTo]] describes the `GoTo` statement, which jumps to one label.

#### Example
```basic error=WB4001
' On ... GoTo is not supported; Select Case does the same job
Dim choice As Integer = 2
On choice GoTo first, second
first:
Print "first"
second:
Print "second"
```

```basic
' The supported form of a choice by number
Dim choice As Integer = 2
Select Case choice
    Case 1
        Print "first"
    Case 2
        Print "second"
End Select
```
```output
second
```

#### See also
[[Select|Select Case]] · [[GoTo]] · [[GoSub]] · [[Return]] · [[WB4001]] · [[control-flow]]

## Operator {#ref-operator}

*Keyword*

```syntax
Operator *symbol* ([*left* As *T*][, *right* As *T*]) As *R*
    *statements*
End Operator
```

Declares an operator of a class or `TYPE`, so that the values of that type can be used with the symbol. The statement is
written inside the class or the `TYPE`. An operator is always `Shared`, so it is called with its operands and not with an
object.

#### Parameters
- *symbol* — the operator to define. The symbols are `+`, `-`, `*`, `/`, `\`, `^`, `&`, `=`, `<>`, `<`, `>`, `<=`, `>=`,
  `Mod`, `And`, `Or`, `Xor` and `Not`.
- *left*, *right* — the operands, of the class type or of another type. A unary operator takes one parameter. A binary
  operator takes two.
- *R* — the type that the operator gives.

#### Returns
The operator's result, of type *R*. The expression that uses the symbol has that type.

#### Errors
- Compile error WB2212 when no parameter of the operator's type is given: `Operator '{op}' needs a parameter of type
  '{type}'`.
- Compile error WB2213 when the operator takes the wrong number of parameters: `Operator '{op}' takes {expected}
  parameter(s)`.
- Compile error WB2214 when a modifier is used on a member that does not allow it: `'{modifier}' is not allowed on
  {what}`.

#### Remarks
- `a + b` calls the operator with `a` and `b` as its two parameters.
- A class that defines `Operator Mod` can be used with the `Mod` keyword. See [[Mod]].
- [[operators]] lists the built-in operators and [[classes]] describes class members.

#### Example
```basic
' A small vector type with + and an equality operator
Class Vec
    Public X As Integer
    Public Y As Integer
    Sub New(x As Integer, y As Integer)
        Me.X = x
        Me.Y = y
    End Sub
    Operator +(a As Vec, b As Vec) As Vec
        Return New Vec(a.X + b.X, a.Y + b.Y)
    End Operator
    Operator =(a As Vec, b As Vec) As Boolean
        Return a.X = b.X And a.Y = b.Y
    End Operator
End Class
Dim p As New Vec(1, 2)
Dim q As Vec = p + New Vec(3, 4)
Print "x=" & q.X & " y=" & q.Y
Print "equal: " & (q = New Vec(4, 6))
```
```output
x=4 y=6
equal: True
```

```basic error=WB2213
' A binary operator such as * needs two parameters; this one has one
Class Vec
    Public X As Integer
    Public Operator *(a As Vec) As Vec
        Return a
    End Operator
End Class
```

> [!QBASIC]
> QBasic has no classes and no operator overloading. The operators in this entry are only a feature of WasBas classes.

#### See also
[[operators]] · [[Mod]] · [[Not]] · [[classes]] · [[WB2212]] · [[WB2213]] · [[WB2214]]

## Option {#ref-option}

*Statement*

```syntax
Option Explicit On | Off
Option Checked On | Off
```

Sets a rule for the whole file. `Option Explicit` says whether every variable must be declared. `Option Checked` says
whether integer arithmetic is checked for overflow. The statement must come before all other statements in the file.

#### Parameters
- *Explicit* — `On` requires every variable to be declared with `Dim` before use. `Off` allows an undeclared variable to be
  used. The default is `On`.
- *Checked* — `On` checks integer and `Long` arithmetic for overflow. `Off` lets the result wrap around. The default is
  `Off`. A program's manifest can set either option, and the `Option` statement changes it for the file.

#### Errors
- Compile error WB1025 when the option name is not `Explicit` or `Checked`: `Unknown option '{name}'`.
- Compile error WB1026 when an `Option` statement comes after another statement: `Option statements must come before all
  other statements`.

#### Remarks
- An `Option` statement that is left out keeps the default. The program does not need to write the default.
- `Option Explicit Off` is useful for a quick test, but a program that is kept should declare its variables.
- [[structure]] shows where the options go in a program, and [[types]] describes the integer types.

#### Example
```basic
' Checked Off lets an Integer wrap around past its largest value
Option Checked Off
Dim a As Integer = 2147483647
a += 1
Print a
Print a - 1
```
```output
-2147483648
 2147483647
```

```basic error=WB1026
' An Option statement must come first in the file
Print "hello"
Option Explicit Off
```

```basic error=WB1025
' Only Explicit and Checked are known options
Option Strict On
```

#### See also
[[structure]] · [[types]] · [[Dim]] · [[WB1025]] · [[WB1026]]

## Optional {#ref-optional}

*Keyword*

```syntax
Sub|Function *name*(*param* As *T*, Optional *param* As *T* = *default*)
```

Marks a parameter that the caller may leave out. The default value is used when the caller gives no argument for it.

#### Parameters
- *default* — the value that the parameter takes when no argument is given. It is written after `=`, and it has the
  parameter's type.

#### Remarks
- The caller can leave out an optional argument, or name it with `name:=value`. Named arguments bind by name after the
  positional ones, so `Tiles(pad:="*", h:=2, w:=2)` is valid, and an omitted optional parameter takes its default.
- [[procedures]] shows the forms of Sub and Function.

#### Example
```basic
' Optional parameters take their defaults; named arguments skip ahead
Function Tiles(w As Integer, Optional h As Integer = 1, Optional pad As String = ".") As String
    Dim s As String
    Dim i As Integer
    For i = 1 To w * h
        s = s & pad
    Next
    Return w & "x" & h & " " & s
End Function
Print Tiles(3)
Print Tiles(2, pad:="#")
Print Tiles(1, h:=3)
```
```output
3x1 ...
2x1 ##
1x3 ...
```

#### See also
[[Sub]] · [[Function]] · [[procedures]] · [[Option]]

## Or {#ref-or}

*Operator*

```syntax
left Or right
```

Combines two values with a bitwise or for whole numbers, or with a logical or for `Boolean` values. The logical form
always evaluates both sides.

#### Parameters
- *left*, *right* — two `Boolean` values, or two whole numbers (`Integer` or `Long`).

#### Returns
For `Boolean` operands, `True` when either side is `True`. For whole numbers, a bit is set when it is set in either
operand.

#### Errors
- Compile error WB2102 when an operand is not a `Boolean` or a whole number, for example a `String`: `Operator 'Or' is not
  defined for {left} and {right}`.

#### Remarks
- `Or` evaluates both sides, even when the left side is `True`. Use [[OrElse]] to stop after the left side when it
  decides the result.
- Bitwise `Or` on numbers is used for flags, as in `flags = 1 Or 4`.
- A class can define its own `Or` with `Operator Or`. See [[Operator]].

#### Example
```basic
' Boolean Or is True when one side is; numbers combine bit by bit
Dim a As Boolean = False
Dim b As Boolean = True
Print "Boolean: " & (a Or b)
Print "bits: " & (5 Or 2)
```
```output
Boolean: True
bits: 7
```

```basic error=WB2102
' Or is not defined for a String operand
Dim s As String = "a"
Print s Or 1
```

#### See also
[[OrElse]] · [[And]] · [[Xor]] · [[Not]] · [[operators]] · [[WB2102]]

## OrElse {#ref-orelse}

*Operator*

```syntax
left OrElse right
```

A short-circuit `Or` for `Boolean` values. The right side is evaluated only when the left side is `False`.

#### Parameters
- *left*, *right* — two `Boolean` values.

#### Returns
`True` when either side is `True`, and `False` when both are `False`.

#### Errors
- Compile error WB2102 when an operand is not `Boolean`, because `OrElse` is defined only for two `Boolean` values.

#### Remarks
- When *left* is `True`, the result is `True` and *right* is not evaluated, so a call on the right side does not run.
- `OrElse` is the one to use for a check that guards a second one. Write `If index < 0 OrElse list(index) = 0` so that
  `list(index)` is read only when `index` is not below 0.
- For whole numbers there is no short-circuit form; use [[Or]].

#### Example
```basic
' The right side is not evaluated once the left side is True
Function Check() As Boolean
    Print "Check was called"
    Return True
End Function
Print "first: " & (True OrElse Check())
Print "second: " & (False OrElse Check())
```
```output
first: True
Check was called
second: True
```

#### See also
[[Or]] · [[AndAlso]] · [[operators]] · [[WB2102]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference o, On to OrElse" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-15: Reference P, PlaySound to PSet

**Files:**
- Create: `documentation/wasbas-manual/en/ref/p.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference P**

File: `documentation/wasbas-manual/en/ref/p.md`
`````markdown
---
id: reference-p
title: PlaySound to PSet
summary: The entries from PlaySound to PSet, covering sound, array resizing, the Print statement, class properties and the pixel command.
---

This part of the reference covers the entries whose names run from PlaySound to PSet. `Print` has the most rules, so its
entry lists the separators, the print zones and the number formats in full. `Preserve` is the option of `ReDim` that keeps
values, and `Property` declares a member that reads and writes like a field.

## PlaySound {#ref-playsound}

{{signatures PlaySound}}

Plays a sound that was loaded with `LoadSound`. The optional arguments set its volume, its pan and its pitch.

#### Parameters
- *snd* — the sound handle, an `Integer`, as returned by `LoadSound`.
- *volume* — optional, a `Double`. The volume runs from 0 to 4, and the default is 1. A value outside the range is clamped to
  it.
- *pan* — optional, a `Double`. The pan runs from -1 (left) to 1 (right), and the default is 0. A value outside the range
  is clamped.
- *pitch* — optional, a `Double`. The pitch runs from 0.25 to 4, and the default is 1. A value outside the range is clamped.

#### Errors
- Runtime error 5 (Illegal function call) when *snd* is not a live sound handle, for example when it is 0, when the sound
  was freed with `FreeSound`, or when the sound was never loaded.

#### Remarks
- `PlaySound` starts the sound and returns at once. Several sounds can play together, each with its own settings.
- `StopSound` stops every voice of a sound, and `FreeSound` stops it and makes its handle invalid. A freed handle raises
  runtime error 5 when it is used again.
- The audio is described at [[sound]].

#### Example
```basic runtime-error=5
' A handle that was never loaded is not a live sound
Dim snd As Integer = 0
PlaySound snd
```

#### See also
[[LoadSound]] · [[StopSound]] · [[FreeSound]] · [[sound]] · [[runtime-errors]]

## Preserve {#ref-preserve}

*Keyword*

```syntax
ReDim Preserve *name*(*bounds*)
```

The `Preserve` option of `ReDim` changes the size of a dynamic array and keeps the values that still have an index in
the new size.

#### Parameters
- *name* — the dynamic array to resize. Its bounds are given as in a `ReDim` without `Preserve`, as in `ReDim Preserve a(1 To 5)`.

#### Remarks
- Each element whose index lies in both the old and the new bounds keeps its value. The check is made for every dimension,
  so a two-dimensional array keeps the elements that are inside the new size on both axes.
- Elements that are outside the new bounds are dropped. Elements that are new are set to the default value of the type,
  which is 0 for a number and an empty string for a `String`.
- The lower bound can change. The values are matched by index, so after `ReDim Preserve a(2 To 4)` the old element 2 is
  still element 2.
- A `ReDim` without `Preserve` gives the array new bounds and new values.
- The examples use a dynamic array, which is declared without bounds, as in `Dim a() As Integer`.
- [[erase]] empties a dynamic array, and [[arrays]] describes the array forms.

#### Example
```basic
' Preserve keeps the values that have an index in the new bounds
Dim a() As Integer
Dim i As Integer
ReDim a(1 To 3)
For i = 1 To 3
    a(i) = i * 10
Next
ReDim Preserve a(1 To 5)
For i = 1 To 5
    Print a(i);
Next
Print
ReDim Preserve a(2 To 4)
For i = 2 To 4
    Print a(i);
Next
Print
```
```output
 10 20 30 0 0
 20 30 0
```

```basic
' A two-dimensional array keeps its elements by index on both axes
Dim m(,) As Integer
Dim r As Integer, c As Integer
ReDim m(1, 1)
For r = 0 To 1
    For c = 0 To 1
        m(r, c) = (r + 1) * 10 + c + 1
    Next
Next
ReDim Preserve m(2, 2)
For r = 0 To 2
    For c = 0 To 2
        Print m(r, c);
    Next
    Print
Next
```
```output
 11 12 0
 21 22 0
 0 0 0
```

#### See also
[[ReDim]] · [[Erase]] · [[UBound]] · [[arrays]]

## Print {#ref-print}

*Statement*

```syntax
Print [*item*][*separator* *item*]... [;|,]
? [*item*]...
```

Writes its items to the console, one after another. A `;` between items joins them with no space. A `,` moves to the next
print zone. A line ends with a newline, unless the statement ends with `;` or `,`. `?` is an alias of `Print`.

#### Parameters
- *item* — any expression of a type that can be written as text: a `String`, a number or a `Boolean`. A value of another
  type, such as a class object, is compile error WB2101.
- *separator* — `;` or `,`, as described under Remarks.

#### Remarks
- **Items with `;`** are written one after another, with nothing added between them. A number that is not negative has a
  leading space, so `Print 1; 2; 3` shows ` 1 2 3`, and `Print -1; -2; -3` shows `-1-2-3`.
- **Items with `,`** move the cursor to the next print zone. The zones are 14 columns wide and start at columns 1, 15, 29,
  43, 57, 71, and so on. The text of the item is written from the start of the zone, and the rest of the zone is spaces.
- **A zone past the end of the screen** starts a new line. The screen is 80 columns wide, so a comma after the zone at
  column 71 goes to a new line, because the next zone at column 85 is past the edge.
- **A trailing `;` or `,`** keeps the cursor on the same line, so the next `Print` continues it. A trailing `,` pads the
  line to the next zone, and an empty item between two commas pads one more zone.
- **A `Print` with no items** writes only the newline. `Print` with `;` at the end and a following `Print` on the same
  line is the way to build a line in parts.
- **Strings** are written as they are, with no space added. A line feed inside a string (`LF`, as in `"a" & LF & "b"`)
  starts a new line.
- **Numbers** are written in their shortest form that reads back as the same value, with a leading space when they are not
  negative. [[Str]] writes the same digits without the leading space, and the `&` operator uses the `Str` rule, so
  `"n=" & 5` gives `n=5`.
- **Integers and Longs** are written with all their digits: `Print 2147483647` shows ` 2147483647`, and `Print -2147483647 - 1`
  shows `-2147483648`.
- **Doubles** are written in fixed form when the decimal exponent is from -5 to 15, so `1e15` shows ` 1000000000000000`.
  Outside that range they use E-notation with a sign on the exponent, as in ` 1E+16`, ` 1E-6` and `-2.5E+20`. Values such
  as `0.1 + 0.2` show all the digits that are needed, as ` 0.30000000000000004`.
- **Singles** use the same rule with a range of -5 to 7 for the exponent, and their digits are the shortest that read back
  as the same single value: `Print 1 / 3` with a `Single` shows ` 0.33333334`.
- **Special values** are written as `Inf`, `-Inf` and `NaN`. Minus zero is written as ` 0`.
- **Booleans** are written as `True` and `False`, with no leading space: `Print True; False` shows `TrueFalse`.
- **`?`** is an alias of `Print`, so `? "hello"` and `Print "hello"` are the same statement.
- **The screen** is 80 columns wide. Text longer than that wraps onto the next screen row, but the printed stream keeps
  the text as one line.

#### Example
```basic
' Separators: ; joins with no space, , moves to the next zone
Print "a", "b"
Print "x"; 1; "y"
Print "ab",
Print "cd"
Print "sum", 7 - 2
```
```output
a             b
x 1y
ab            cd
sum            5
```

```basic
' Number and Boolean forms
Dim x As Integer = -3
Dim y As Double = 1.5
Print "x="; x; " y="; y
Print x; y; "!"
Dim t As Boolean = True
Dim f As Boolean
Print t; f
Print Str(42)
Print 0.1 + 0.2
Print 1 / 3
```
```output
x=-3 y= 1.5
-3 1.5!
TrueFalse
42
 0.30000000000000004
 0.3333333333333333
```

```basic
' ? is the same statement as Print; a trailing comma keeps the line open
? "hello"
? 1 + 1
? "a"; "b",
? "c"
```
```output
hello
 2
ab            c
```

```basic
' Zones 1 to 71 fit on one line; the zone at column 85 starts a new line
Print 1, 2, 3, 4, 5, 6, 7
Print "done"
```
```output
 1             2             3             4             5             6
 7
done
```

```basic error=WB2101
' An object has no text form that Print can write
Class Box
    Public Size As Integer
End Class
Dim b As New Box
Print b
```

#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[WB2101]]

## Property {#ref-property}

*Keyword*

```syntax
[Default] Property *name*[(*params*)] As *type* [= *value*]
[ReadOnly] Property *name* As *type*
    Get
        [statements]
    End Get
    Set(*value* As *type*)
        [statements]
    End Set
End Property
```

Declares a member of a class that is read and written like a field, `obj.name`, but runs code in its `Get` and `Set`
accessors. A property without accessors stores its value, like a field; this is an auto-property. A property can also
take parameters, which makes it an indexed property such as `Item(i)`.

#### Parameters
- *name* — the name of the property. It follows the same rules as a field name.
- *params* — optional parameters for an indexed property.
- *type* — the type of the value.
- *value* — for an auto-property, the initial value written after `=`.

#### Remarks
- A **full property** has a `Get` accessor, and it may have a `Set` accessor. `Set` receives the new value as its one
  parameter, under the name the programmer gives it.
- A `ReadOnly` property has no `Set` accessor. Writing a `Set` to a `ReadOnly` property is compile error WB2214.
- A full property needs a `Get` accessor. Without one the compiler reports WB2216, `Property '{name}' needs a Get accessor`.
- A `Default` property is the one that `obj(i)` uses. It must have parameters, and a class can have only one. A second one
  is WB2214, and a `Default` property without parameters is WB2214 too.
- In an `Interface`, a property is declared without accessors, and only `ReadOnly` may come before `Property`.
- [[classes]] describes class members, and [[Map]] uses `Default Property Item` for its `name(key)` form.

#### Example
```basic
' A full property converts on the way in and out; a ReadOnly one only reads
Class Thermo
    Private m_c As Double
    Public Property Celsius As Double
        Get
            Return m_c
        End Get
        Set(value As Double)
            m_c = value
        End Set
    End Property
    Public ReadOnly Property Kelvin As Double
        Get
            Return m_c + 273.15
        End Get
    End Property
End Class
Dim t As New Thermo
t.Celsius = 0
Print "Kelvin: " & t.Kelvin
```
```output
Kelvin: 273.15
```

```basic error=WB2214
' ReadOnly forbids a Set accessor
Class Thermo
    Private m_c As Double
    Public ReadOnly Property Kelvin As Double
        Get
            Return m_c + 273.15
        End Get
        Set(value As Double)
            m_c = value - 273.15
        End Set
    End Property
End Class
```

#### See also
[[classes]] · [[Map]] · `Default` · `ReadOnly` · [[WB2214]] · [[WB2216]]

## PSet {#ref-pset}

{{signatures PSet}}

Sets the pixel at *x*, *y* to *color*.

#### Parameters
- *x*, *y* — the position of the pixel in screen pixels, counted from the top left corner. They are `Double` values, so a
  whole number is accepted.
- *color* — the colour, an `Integer` such as the one that [[RGB]] returns.

#### Errors
- None. The statement raises no error at run time.

#### Remarks
- The colour is an `Integer` with the red, green and blue parts of [[RGB]], so `PSet x, y, RGB(255, 0, 0)` draws a red pixel.
- For a shape, [[Line]] and [[Rect]] draw in one call. [[screen]] describes the screen and the coordinate system.

#### Example
```basic
' One red pixel, then a line of text to show the program went on
PSet 10, 20, RGB(255, 0, 0)
Print "pixel set"
```
```output
pixel set
```

#### See also
[[RGB]] · [[Line]] · [[Rect]] · [[Flip]] · [[screen]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference p, PlaySound to PSet" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-16: Reference Q, Queue to QUOTE

**Files:**
- Create: `documentation/wasbas-manual/en/ref/q.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference Q**

File: `documentation/wasbas-manual/en/ref/q.md`
`````markdown
---
id: reference-q
title: Queue to QUOTE
summary: The Queue class with its members, and the QUOTE constant.
---

This part of the reference covers the prelude class `Queue` and the constant `QUOTE`. A queue keeps items in the order in
which they were added, so the first item added is the first one taken out.

## Queue {#cls-queue}

*Type*

```syntax
Dim name As New Queue(Of T)
name.Enqueue(item)
item = name.Dequeue()
```

A `Queue(Of T)` is a first-in, first-out list of values of type `T`. It is a prelude class, so it needs no import. Items
are added at the back with [[Queue.Enqueue]] and taken from the front with [[Queue.Dequeue]]. [[Queue.Peek]] reads the
front item without taking it out. The chapter [[collections]] compares queues with the other collection classes, and
[[generics]] explains the `Of` type parameter.

#### Remarks
- The queue grows as items are added. Its storage is a ring buffer that roughly doubles when it is full.
- `Count` is the number of items in the queue. [[Queue.Clear]] removes all of them.
- A `Dequeue` or a `Peek` on an empty queue raises runtime error 5 (Illegal function call). Check `Count` first when the
  queue may be empty.
- A queue has no default item, so `For Each` over a queue is compile error WB2129. To visit the items, take them out with
  [[Queue.Dequeue]] in a loop that tests `Count`.

#### Example
```basic
' Items come out in the order they went in
Dim jobs As New Queue(Of String)
jobs.Enqueue("print")
jobs.Enqueue("scan")
jobs.Enqueue("mail")
Print "waiting: " & jobs.Count
Print "next: " & jobs.Peek()
Print "took: " & jobs.Dequeue()
Print "took: " & jobs.Dequeue()
Print "waiting: " & jobs.Count
```
```output
waiting: 3
next: print
took: print
took: scan
waiting: 1
```

#### See also
[[collections]] · [[generics]] · [[Stack]] · [[Map]] · [[List]] · [[Queue.New]] · [[Queue.Dequeue]]

### Queue.New {#cls-queue-new}

```syntax
Dim name As New Queue(Of T)
```

Creates an empty queue. The constructor takes no arguments.

#### Parameters
None. The type *T* is given in the `Of` list of the declaration, as in `New Queue(Of Integer)`.

#### Errors
None.

#### Remarks
- A new queue has no items, so `Count` is 0.
- Use `Dim name As New Queue(Of T)`, which creates the queue at the declaration. A variable that is only declared as
  `Dim name As Queue(Of T)` holds `Nothing` until it is given a queue.

#### Example
```basic
' A new queue is empty
Dim work As New Queue(Of Integer)
Print "items at the start: " & work.Count
work.Enqueue(9)
Print "items after one add: " & work.Count
```
```output
items at the start: 0
items after one add: 1
```

#### See also
[[Queue]] · [[Queue.Clear]] · [[classes]]

### Queue.Clear {#cls-queue-clear}

```syntax
name.Clear()
```

Removes every item from the queue.

#### Parameters
None.

#### Errors
None.

#### Remarks
- After `Clear`, `Count` is 0, and a `Dequeue` or a `Peek` raises runtime error 5 until an item is added again.
- The queue can be used again at once: `Enqueue` adds to the empty queue as usual.

#### Example
```basic
' Clear removes the items, and the queue keeps working
Dim tasks As New Queue(Of String)
tasks.Enqueue("a")
tasks.Enqueue("b")
tasks.Clear()
Print "items: " & tasks.Count
tasks.Enqueue("c")
Print "first: " & tasks.Dequeue()
```
```output
items: 0
first: c
```

#### See also
[[Queue]] · [[Queue.Count]] · [[Queue.Dequeue]]

### Queue.Count {#cls-queue-count}

```syntax
name.Count
```

A read-only `Integer` property with the number of items in the queue.

#### Parameters
None. `Count` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- `Count` goes up by one for each `Enqueue`, and down by one for each `Dequeue`.
- `Count` is 0 for an empty queue, so `If q.Count > 0 Then` guards a `Dequeue`.

#### Example
```basic
' Count goes up with Enqueue and down with Dequeue
Dim steps As New Queue(Of Integer)
steps.Enqueue(1)
steps.Enqueue(2)
Print "count: " & steps.Count
Print "took: " & steps.Dequeue()
Print "count: " & steps.Count
```
```output
count: 2
took: 1
count: 1
```

#### See also
[[Queue]] · [[Queue.Clear]] · [[Map.Count]]

### Queue.Dequeue {#cls-queue-dequeue}

```syntax
item = name.Dequeue()
```

Removes the front item of the queue and returns it.

#### Parameters
None.

#### Returns
A value of type `T`: the item that was added first among the items still in the queue.

#### Errors
- Runtime error 5 (Illegal function call) when the queue is empty.

#### Remarks
- `Dequeue` changes the queue: the item is gone, and the next item becomes the front.

#### Example
```basic
' Dequeue returns the oldest item; an empty queue is an error
Dim letters As New Queue(Of String)
letters.Enqueue("x")
letters.Enqueue("y")
Print letters.Dequeue()
Print letters.Dequeue()
Print "left: " & letters.Count
```
```output
x
y
left: 0
```

```basic runtime-error=5
' Taking from an empty queue is runtime error 5
Dim none As New Queue(Of Integer)
Print none.Dequeue()
```

#### See also
[[Queue]] · [[Queue.Enqueue]] · [[Queue.Peek]] · [[runtime-errors]]

### Queue.Enqueue {#cls-queue-enqueue}

```syntax
name.Enqueue(item)
```

Adds *item* at the back of the queue.

#### Parameters
- *item* — the value to add, of type `T`.

#### Errors
None.

#### Remarks
- `Enqueue` is a `Sub`, so it has no result to use.
- An item may be added more than once. Each addition is a separate item.

#### Example
```basic
' Enqueue adds at the back, so the front item is still the first one added
Dim jobs As New Queue(Of String)
jobs.Enqueue("first")
jobs.Enqueue("second")
Print "front: " & jobs.Peek()
Print "count: " & jobs.Count
```
```output
front: first
count: 2
```

#### See also
[[Queue]] · [[Queue.Dequeue]] · [[Queue.Peek]]

### Queue.Peek {#cls-queue-peek}

```syntax
item = name.Peek()
```

Returns the front item of the queue without removing it.

#### Parameters
None.

#### Returns
A value of type `T`: the item that the next `Dequeue` would return.

#### Errors
- Runtime error 5 (Illegal function call) when the queue is empty.

#### Remarks
- `Peek` does not change the queue, so `Count` is the same before and after.
- Use `Peek` to look at the next item before deciding whether to take it out.

#### Example
```basic
' Peek reads the front item; the count does not change
Dim ids As New Queue(Of Integer)
ids.Enqueue(42)
Print "peek: " & ids.Peek()
Print "peek again: " & ids.Peek()
Print "count: " & ids.Count
```
```output
peek: 42
peek again: 42
count: 1
```

```basic runtime-error=5
' Peek on an empty queue is runtime error 5
Dim none As New Queue(Of Integer)
Print none.Peek()
```

#### See also
[[Queue]] · [[Queue.Dequeue]] · [[Queue.Count]] · [[runtime-errors]]

## QUOTE {#ref-quote}

*Constant*

```syntax
QUOTE
```

A `String` constant that holds one double quote character (`"`). It lets a program put a quote into a string without
doubling it.

#### Remarks
- `QUOTE` is a constant, so it cannot be assigned to.
- Inside a string literal, a double quote is written as two double quotes, as in `"say ""hi"""`. `QUOTE` is the easier
  form when the quote is joined with `&`.
- Its length is 1, so `Len(QUOTE)` is 1, and its character code is 34.
- The other built-in text constants are `LF` for a line feed and `TAB` for a horizontal tab. [[strings]] lists them.

#### Example
```basic
' QUOTE joins a quote character into a string
Print QUOTE & "q" & QUOTE
Print "[" & Len(QUOTE) & "]"
```
```output
"q"
[1]
```

#### See also
[[strings]] · [[Asc]] · [[Chr]] · [[Len]] · [[Print]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference q, Queue to QUOTE" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-17: Reference R, Randomize to RuntimeError

**Files:**
- Create: `documentation/wasbas-manual/en/ref/r.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference R**

File: `documentation/wasbas-manual/en/ref/r.md`
`````markdown
---
id: reference-r
title: Randomize to RuntimeError
summary: The entries from Randomize to RuntimeError, covering random numbers, DATA reading, array resizing, returns, strings, colours and the runtime error class.
---

This part of the reference covers the entries whose names run from Randomize to RuntimeError. It includes the random
number functions, the `Read` and `Restore` pair that reads `Data` items, `ReDim`, the `Return` statement, the string
functions `Replace`, `Right` and `RTrim`, the colour function `RGB`, and the `RuntimeError` class that a `Catch` receives.

## Randomize {#ref-randomize}

{{signatures Randomize}}

Seeds the random number generator, so that [[Rnd]] gives a repeatable sequence. Without an argument, the seed comes from
the timer, so each run differs.

#### Parameters
- *seed* — optional, a `Double`. The same seed always gives the same sequence of [[Rnd]] values.

#### Errors
None.

#### Remarks
- `Randomize seed` seeds the generator, and the next [[Rnd]] values follow from that seed.
- `Randomize` without an argument seeds the generator from the timer. Use it once at the start of a game so that each run
  is different.
- A program that needs the same numbers on every run gives an explicit seed, as the example shows.

#### Example
```basic
' The same seed gives the same sequence
Randomize 42
Dim a1 As Double = Rnd()
Dim a2 As Double = Rnd()
Randomize 42
Dim b1 As Double = Rnd()
Dim b2 As Double = Rnd()
Print "same sequence: " & (a1 = b1 And a2 = b2)
```
```output
same sequence: True
```

#### See also
[[Rnd]] · [[Timer]] · [[math]]

## Read {#ref-read}

*Statement*

```syntax
Read *variable*[, *variable*...]
```

Reads the next items from the `Data` statements of the program into the variables, in order. Each variable takes one item.

#### Parameters
- *variable* — a numeric or `String` variable, array element or field. The item is converted to the type of the variable.

#### Errors
- Runtime error 4 (Out of DATA) when there is no item left to read.
- Runtime error 13 (Type mismatch) when a text item is read into a numeric variable. The item is not used up, so a later
  `Read` can read it into a `String`, as the example shows.

#### Remarks
- The items are read in the order of the `Data` statements in the program, however they are placed in the source.
- `Read` keeps a pointer to the next item. [[Restore]] moves the pointer back, to the start or to a label.
- A failed `Read` does not move the pointer, so the item that caused the error is still the next item.
- [[exceptions]] describes the `Try` statement that catches these errors.

#### Example
```basic
' Read takes items in order; a text item raises 13 and stays unread
Dim n As Integer
Dim s As String
Dim k As Integer
For k = 1 To 4
    Try
        Read n
        Print "number " & n
    Catch e As RuntimeError When e.Number = 13
        Read s
        Print "text " & s & " (error " & e.Number & ")"
    Catch e As RuntimeError
        Print "error " & e.Number & ": " & e.Message
    End Try
Next
Restore
Read n
Print "again " & n
Data 7, "seven", 8
```
```output
number 7
text seven (error 13)
number 8
error 4: Out of DATA
again 7
```

```basic runtime-error=4
' Reading past the last item is runtime error 4
Dim n As Integer
Read n
Read n
Data 1
```

#### See also
[[Restore]] · [[Data]] · [[exceptions]] · [[WB2101]]

## Rect {#ref-rect}

{{signatures Rect}}

Draws a box whose top left corner is at *x*, *y*. The box is *w* pixels wide and *h* pixels high.

#### Parameters
- *x*, *y* — the top left corner of the box, in screen pixels. They are `Double` values.
- *w*, *h* — the width and the height, in pixels. They are `Double` values.
- *color* — the colour, an `Integer` such as the one that [[RGB]] returns.
- *filled* — optional. Left out, the box is filled. `False` draws only its outline.

#### Errors
None. The statement raises no error at run time.

#### Remarks
- A box with a width or a height of 0 or less is invisible.
- Unlike [[Circle]], which takes its centre, `Rect` takes the top left corner.
- The first drawing call opens the graphics screen, unless [[Screen]] was called before it. Until then the screen is 640 x 360 pixels.
- [[drawing-commands]] describes the shape commands together, with the `filled` argument.

#### Example
```basic graphics frames=1
' A filled box, then an outlined box below it
Screen 320, 240
Cls RGB(12, 16, 28)
Rect 20, 20, 80, 50, RGB(255, 120, 90)
Rect 20, 100, 80, 50, RGB(255, 120, 90), False
Flip
```

#### See also
[[Circle]] · [[Line]] · [[PSet]] · [[RGB]] · [[Screen]] · [[drawing-commands]]

## ReDim {#ref-redim}

*Statement*

```syntax
ReDim [Preserve] *name*(*bounds*)
```

Sets the size of a dynamic array. A dynamic array is declared with no bounds, as in `Dim a() As Integer`, and `ReDim`
gives it bounds. Each `ReDim` makes new elements, and the values of the old elements are lost unless `Preserve` is given.

#### Parameters
- *name* — the dynamic array to size.
- *bounds* — the upper bound, or the lower and upper bound with `To`, such as `1 To 5`. Each bound is an `Integer`.
- `Preserve` — keeps the values of the elements whose index is in both the old and the new bounds. See [[Preserve]].

#### Errors
- Runtime error 9 (Subscript out of range) when a bound makes the array size negative, such as `ReDim a(-2)`. The array
  keeps its old size and values.

#### Remarks
- The first `ReDim` of a dynamic array sets its size. A `ReDim` can be run again to change it.
- [[Erase]] empties an array, and [[UBound]] gives the upper bound of an array.

#### Example
```basic
' A failed ReDim keeps the old array; a Preserve grows it
Dim a() As Integer
ReDim a(3)
a(3) = 33
Try
    ReDim a(-2)
Catch e As RuntimeError
    Print "redim: " & e.Number & " " & e.Message & ", ubound " & UBound(a) & ", a(3) " & a(3)
End Try
ReDim Preserve a(5)
Print "grown: " & UBound(a) & " " & a(3)
```
```output
redim: 9 Subscript out of range, ubound 3, a(3) 33
grown: 5 33
```

#### See also
[[Preserve]] · [[Erase]] · [[UBound]] · [[arrays]] · [[WB2101]]

## Replace {#ref-replace}

{{signatures Replace}}

Returns a copy of *s* in which every occurrence of *find* is replaced by *replacement*. The search goes from left to right,
and the text that is replaced is not searched again.

#### Parameters
- *s* — the string to search.
- *find* — the text to look for.
- *replacement* — the text that takes its place.

#### Returns
A `String`: the new text. When *find* does not occur in *s*, the result is *s*.

#### Errors
- Runtime error 7 (Out of memory) when the result would be longer than 16777216 characters.

#### Remarks
- When *find* is an empty string, the result is *s* unchanged. An empty search would otherwise match between every
  character, so `Replace` does nothing in that case.
- The comparison is case-sensitive: `"A"` and `"a"` are different text.
- `Replace` does not change *s*, because strings are not changed in place.
- [[strings]] describes the other string functions.

#### Example
```basic
' Every "-" is replaced; an empty find string changes nothing
Print Replace("a-b-c", "-", "+")
Print Replace("aaa", "a", "bb")
Print Replace("abc", "", "x")
```
```output
a+b+c
bbbbbb
abc
```

#### See also
[[Mid]] · [[Right]] · [[InStr]] · [[strings]]

## Restore {#ref-restore}

*Statement*

```syntax
Restore
Restore *label*
```

Moves the `Read` pointer back, so that the next [[Read]] takes the first item of the `Data` statements, or the first item
after *label*.

#### Parameters
- *label* — optional, a line label that is placed before a `Data` statement.

#### Errors
None of its own. A later `Read` can raise runtime error 4 when no item is left.

#### Remarks
- `Restore` with no label moves the pointer to the first `Data` item of the program.
- `Restore` with a label moves the pointer to the items of the `Data` statement after that label.
- [[Read]] describes the reading of the items and their errors.

#### Example
```basic
' Restore starts the data again from its first item
Dim n As Integer
Read n
Read n
Restore
Read n
Print "first again: " & n
Data 7, 8
```
```output
first again: 7
```

#### See also
[[Read]] · [[Data]] · [[GoTo]]

## Return {#ref-return}

*Statement*

```syntax
Return
Return *value*
```

Ends a `Sub` or a `Function` and returns to the caller. In a `Function`, `Return` gives the value that the function returns.

#### Parameters
- *value* — the value to return from a `Function`, of the function's return type. A `Return` in a `Sub` has no value.

#### Errors
- Compile error WB1022 when a `Sub` has `Return` with a value: `'Return' in a Sub cannot have a value`.
- Compile error WB1023 when a `Function` has `Return` without a value: `'Return' in a Function needs a value`.
- Compile error WB1024 when `Return` stands outside a `Sub` or a `Function`: `'Return' is only allowed inside a Sub or
  Function`.

#### Remarks
- A procedure that reaches its `End Sub` or `End Function` returns in the same way, without a `Return`. For a `Function`,
  the value is then the one last assigned to the function's name.
- `Return` leaves the procedure at once, so the statements after it do not run.
- The `GoSub` form of return is not supported in WasBas, and [[GoSub]] explains why.
- [[procedures]] describes `Sub` and `Function`.

#### Example
```basic
' A Function returns its value; Return leaves at once
Function Sign(n As Integer) As Integer
    If n < 0 Then Return -1
    If n > 0 Then Return 1
    Return 0
End Function
Print Sign(-5); Sign(0); Sign(12)
```
```output
-1 0 1
```

```basic error=WB1022
' A Sub returns nothing
Sub Greet()
    Return "hello"
End Sub
```

#### See also
[[Sub]] · [[Function]] · [[GoSub]] · [[procedures]] · [[WB1022]] · [[WB1023]] · [[WB1024]]

## RGB {#ref-rgb}

{{signatures RGB}}

Returns the colour that has the red, green and blue parts given, as one whole number in the form `&HRRGGBB`.

#### Parameters
- *r* — the red part, from 0 to 255.
- *g* — the green part, from 0 to 255.
- *b* — the blue part, from 0 to 255.

#### Returns
An `Integer`: `r` times 65536, plus `g` times 256, plus `b`.

#### Errors
None.

#### Remarks
- The colour value is what the graphics commands take, such as [[PSet]] and [[Line]].
- `&HFF0000` is pure red, `&H00FF00` pure green and `&H0000FF` pure blue. `RGB(255, 0, 0)` gives the same number as `&HFF0000`.

#### Example
```basic
' The red, green and blue parts are packed into one number
Print RGB(255, 0, 0)
Print RGB(0, 255, 0)
Print RGB(0, 0, 255)
Print RGB(255, 0, 0) = &HFF0000
```
```output
 16711680
 65280
 255
True
```

#### See also
[[PSet]] · [[Line]] · [[Rect]] · [[screen]]

## Right {#ref-right}

{{signatures Right}}

Returns the last *n* characters of *s*. `Right$` is an alias of `Right` and does the same work.

#### Parameters
- *s* — the string to cut.
- *n* — the number of characters to return, as an `Integer`.

#### Returns
A `String` with the last *n* characters of *s*.

#### Errors
- Runtime error 5 (Illegal function call) when *n* is negative.

#### Remarks
- Positions and lengths count UTF-16 code units, the same units that [[Len]] counts.
- `Right` is the mirror of [[Left]], and [[Mid]] takes a part from any position.

#### Example
```basic
' Right gives the end of a string
Print Right("WasBas", 3)
Print Right$("name.bas", 4)
```
```output
Bas
.bas
```

```basic runtime-error=5
' A negative count is an illegal call
Dim n As Integer = -1
Print Right("abc", n)
```

#### See also
[[Left]] · [[Mid]] · [[Len]] · [[strings]]

## Rnd {#ref-rnd}

{{signatures Rnd}}

Returns a pseudo-random number from 0 up to, but not including, 1. With an argument, it also reseeds or repeats the
sequence.

#### Parameters
- *x* — optional, a `Double`. Its sign and value choose what `Rnd` does, as described under Remarks.

#### Returns
A `Double` in the range from 0 to 1, not including 1.

#### Errors
None.

#### Remarks
- `Rnd` with no argument gives the next number in the sequence.
- `Rnd(x)` with *x* below 0 reseeds the generator from *x* and then gives a number. The same *x* gives the same sequence.
- `Rnd(x)` with *x* equal to 0 gives the last number again, and does not advance the sequence.
- `Rnd(x)` with *x* above 0 gives the next number in the sequence.
- To get a whole number from 1 to *n*, use `Int(Rnd() * n) + 1`. [[Randomize]] sets the seed.

#### Example
```basic
' Rnd is always from 0 up to 1; a reseed repeats the values
Dim r As Double = Rnd()
Print "in range: " & (r >= 0 And r < 1)
Dim first As Double = Rnd(-7)
Dim again As Double = Rnd(-7)
Print "repeat: " & (first = again)
Dim last As Double = Rnd(0)
Print "last again: " & (last = Rnd(0))
```
```output
in range: True
repeat: True
last again: True
```

#### See also
[[Randomize]] · [[Int]] · [[math]]

## RTrim {#ref-rtrim}

{{signatures RTrim}}

Returns *s* with its trailing spaces removed. `RTrim$` is an alias of `RTrim` and does the same work.

#### Parameters
- *s* — the string to trim.

#### Returns
A `String` with no space characters at its end.

#### Errors
None.

#### Remarks
- Only the space character (code 32) is removed. A tab or a line feed at the end of *s* stays.
- `RTrim` leaves the start of the string as it is.

#### Example
```basic
' Trailing spaces go; the text inside stays
Print "[" & RTrim("abc   ") & "]"
Print "[" & RTrim$("  x  ") & "]"
```
```output
[abc]
[  x]
```

#### See also
[[Len]] · [[strings]]

## RuntimeError {#cls-runtimeerror}

*Class*

```syntax
Catch e As RuntimeError
Throw New RuntimeError(number)
```

The exception class for the runtime errors of WasBas. A runtime error that a `Try` catches arrives as a `RuntimeError`,
with its number and a message. The class inherits from `Exception`, so a `Catch` for `Exception` also catches it.

#### Remarks
- The message is the text for the number, such as `Out of DATA` for 4 or `Subscript out of range` for 9. A number that has
  no text of its own gives `Runtime error` followed by the number.
- The runtime errors that have text are 4, 5, 6, 7, 9, 11, 13, 28, 52, 53, 62, 91 and 1000. Error 3 has text too, but
  WasBas does not raise it.
- A program can raise its own runtime error with `Throw New RuntimeError(number)`.
- [[exceptions]] describes the `Try` statement and the other exception classes.

#### Example
```basic
' A RuntimeError from a program carries its number and message
Try
    Throw New RuntimeError(5)
Catch e As RuntimeError
    Print "error " & e.Number & ": " & e.Message
End Try
```
```output
error 5: Illegal function call
```

#### See also
[[RuntimeError.New]] · [[RuntimeError.Number]] · [[exceptions]] · [[Exception]] · [[runtime-errors]]

### RuntimeError.New {#cls-runtimeerror-new}

```syntax
Dim name As New RuntimeError(number)
Throw New RuntimeError(number)
```

Creates a runtime error object with the given number.

#### Parameters
- *number* — the runtime error number, an `Integer`.

#### Errors
None.

#### Remarks
- The message of the new object is the text for *number*, as listed under [[RuntimeError]].
- Creating the object raises nothing. `Throw` raises it.

#### Example
```basic
' The object holds the number and its text, and nothing is raised yet
Dim err As New RuntimeError(9)
Print err.Number & " " & err.Message
```
```output
9 Subscript out of range
```

#### See also
[[RuntimeError]] · [[RuntimeError.Number]] · [[Throw]]

### RuntimeError.Number {#cls-runtimeerror-number}

```syntax
name.Number
```

A read-only `Integer` property with the runtime error number.

#### Parameters
None. `Number` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- The value is the number that the error was raised with, such as 13 for a type mismatch.
- A `Catch` that tests `e.Number` picks out one kind of error, as the example in [[Read]] does with `When e.Number = 13`.

#### Example
```basic
' Number tells the kinds of error apart
Dim n As Integer
Try
    Read n
Catch e As RuntimeError When e.Number = 4
    Print "no data: " & e.Number
End Try
```
```output
no data: 4
```

#### See also
[[RuntimeError]] · [[RuntimeError.New]] · [[Read]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference r, Randomize to RuntimeError" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-18: Reference S, Screen to Sub

**Files:**
- Create: `documentation/wasbas-manual/en/ref/s.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference S**

File: `documentation/wasbas-manual/en/ref/s.md`
`````markdown
---
id: reference-s
title: Screen to Sub
summary: The keywords, builtins and prelude classes from Screen to Sub, with their forms, rules and examples.
---

This part of the reference covers every keyword, builtin and prelude class whose name starts with S. Each entry gives the form, the rules and an example.

## Screen {#ref-screen}

{{signatures Screen}}

Opens the graphics screen at *w* by *h* pixels and clears it. From then on, drawing commands paint on this screen, and the text console gives way to it. `Print` output still reaches the console panel.

#### Parameters
- *w* — the width in pixels, from 16 to 2048.
- *h* — the height in pixels, from 16 to 2048.

#### Errors
Runtime error 5 (Illegal function call) when *w* or *h* is outside 16 to 2048. The screen still opens and is cleared, but it keeps the size it had before. See [[rt5]].

#### Remarks
- A program that never calls `Screen` gets a screen of 640 by 360 pixels when it first draws. [[ScreenWidth]] and [[ScreenHeight]] report that size until `Screen` changes it.
- A second `Screen` resizes the screen and clears it again.
- Pixel coordinates count from 0 at the top left corner.
- Drawing paints a frame that nobody sees yet. To show each frame of an animation, call [[Flip]] once per frame. Until the first `Flip`, the picture shows without one.
- [[Cls]] clears the screen to a colour without changing its size.

#### Example
```basic graphics frames=1 title="A circle on a dark blue screen"
' Open a small screen, clear it to dark blue and draw a yellow circle
Screen 320, 180
Cls RGB(16, 24, 48)
Circle 160, 90, 60, RGB(255, 200, 0)
```

A size outside the limits is a runtime error, and the program stops there.

```basic runtime-error=5
' 8 is below the minimum of 16, so the size is refused
Screen 8, 200
```

> [!QBASIC]
> QBasic's `SCREEN` takes a mode number, such as `SCREEN 12`. WasBas's `Screen` takes a size in pixels instead, and it has no modes.

#### See also
[[ScreenWidth]] · [[ScreenHeight]] · [[Cls]] · [[Flip]] · [[drawing-commands]] · [[screen]]

## ScreenHeight {#ref-screenheight}

{{signatures ScreenHeight}}

Returns the height of the graphics screen in pixels.

#### Parameters
None.

#### Returns
An `Integer`: 360 before the program sets the screen size, and the *h* of the last [[Screen]] call after that.

#### Errors
None.

#### Remarks
- Use `ScreenHeight` with [[ScreenWidth]] to place things relative to the screen's bottom edge or centre, so the same code works after a `Screen` call changes the size.

#### Example
```basic
' The height is 360 until Screen sets it; then it is 180
Print ScreenHeight
Screen 320, 180
Print ScreenHeight
Screen 16, 16
Print ScreenWidth; ScreenHeight
```
```output
 360
 180
 16 16
```

#### See also
[[ScreenWidth]] · [[Screen]] · [[SetFrames]]

## ScreenWidth {#ref-screenwidth}

{{signatures ScreenWidth}}

Returns the width of the graphics screen in pixels.

#### Parameters
None.

#### Returns
An `Integer`: 640 before the program sets the screen size, and the *w* of the last [[Screen]] call after that.

#### Errors
None.

#### Remarks
- A failed [[Screen]] call, which raises runtime error 5, leaves the width unchanged.

#### Example
```basic
' The width is 640 until Screen sets it; then it is 320
Print ScreenWidth & "x" & ScreenHeight
Screen 320, 180
Print ScreenWidth & "x" & ScreenHeight
```
```output
640x360
320x180
```

The example joins the numbers with `&`, which writes them without the leading space that `Print` adds in front of each number after a `;`. See [[strings]] for how numbers print.

#### See also
[[ScreenHeight]] · [[Screen]]

## Select {#ref-select}

*Statement*

```syntax
Select Case *subject*
    Case *item* [, *item*] ...
        *statements*
    [Case Else
        *statements*]
End Select
```

Runs the statements of the first `Case` clause with an item that matches *subject*. Each item can be a value, a range written with `To`, or a comparison written with `Is`. `Case Else` runs when no clause matches.

#### Parameters
- *subject* — any expression. It is evaluated once, before the first `Case`.
- *item* — one of three forms:
  - *value*, which matches when the subject equals it;
  - *first* `To` *last*, which matches when the subject is at least *first* and at most *last*;
  - `Is` *op* *value*, which matches when the comparison *subject op value* is true. The operator *op* is `=`, `<>`, `<`, `<=`, `>` or `>=`.
- *statements* — the code of one clause. It may be empty.

#### Returns
None.

#### Errors
- [[WB1010]] when the first line after `Select Case` is not a `Case`, when a `Case` has no item, or when `Is` is not followed by a comparison operator.
- [[WB1017]] when a `Case` clause follows `Case Else`. That includes a second `Case Else`.
- [[WB1013]] when the block has no `End Select`.
- [[WB2102]] when an item cannot be compared with the subject, for example a string item with an `Integer` subject.
- [[WB1028]] when a `Case` stands outside a `Select Case` block.

#### Remarks
- Only the first matching clause runs. A later clause that would also match is skipped. A value that appears in two clauses is not an error.
- The clauses are tested from top to bottom, and the items of one clause from left to right. Once an item matches, the rest of its clause and the clauses below are not evaluated.
- Each item is compared with the subject with the operator that the item implies, using the common type of both. The subject itself is never converted. A `Double` subject with `Integer` items is compared as a `Double`.
- A range includes both ends. A range whose first value is above its last value matches nothing, and it is not an error.
- Strings compare one code unit at a time, in ordinal order. Upper-case letters sort before lower-case letters, so `"Mango"` is less than `"a"`.
- `Case Else` must come last, and it runs only when no other clause matched. Without it, a subject with no matching clause runs nothing.
- A clause body may be empty.
- `Exit Select` leaves the innermost `Select Case` block early. Outside a `Select` block it is [[WB1020]].
- `Select Case` can be nested, and it is often placed inside a loop, which repeats the whole block.
- The forms are taught with examples in [[control-flow]].

#### Example
```basic
' Each value meets the first Case that matches it
Dim n As Integer
For n = 0 To 12 Step 3
    Select Case n
        Case 0
            Print n; " zero"
        Case 1, 2, 3
            Print n; " small"
        Case 4 To 7
            Print n; " medium"
        Case Is > 10
            Print n; " large"
        Case Else
            Print n; " other"
    End Select
Next
```
```output
 0 zero
 3 small
 6 medium
 9 other
 12 large
```

A `Select` on strings compares them in code unit order.

```basic
' Strings compare by code unit, so "Mango" sorts before "a"
Dim words(4) As String
Dim i As Integer
words(0) = "apple"
words(1) = "kiwi"
words(2) = "zebra"
words(3) = ""
words(4) = "Mango"
For i = 0 To 4
    Select Case words(i)
        Case ""
            Print "empty"
        Case "apple", "pear"
            Print "pome"
        Case "a" To "m"
            Print "a to m: "; words(i)
        Case Is >= "n"
            Print "n or later: "; words(i)
        Case Else
            Print "else: "; words(i)
    End Select
Next
```
```output
pome
a to m: kiwi
n or later: zebra
empty
else: Mango
```

#### See also
[[Case]] · [[Is]] · [[To]] · [[Exit]] · [[If]] · [[control-flow]]

## Set {#cls-set}

```syntax
Dim name As New Set(Of T)
```

`Set(Of T)` is a prelude class that holds distinct values of type *T*. Adding a value that is already in the set changes nothing. The items keep the order in which they were first added, so a loop over [[Set.ToList]] always visits them in the same order.

#### Parameters
The class is generic. *T* is the type of the items, given as in `Set(Of String)` or `Set(Of Integer)`.

#### Returns
None.

#### Errors
None of its own. The members listed below describe their errors.

#### Remarks
- `Set` is built on `Map(Of T, Boolean)`. Its items are the keys of a hash table, so [[Set.Add]], [[Set.Contains]] and [[Set.Remove]] take about constant time on average. [[Set.ToList]] copies every item and takes time in proportion to the count. The equality and hashing rules that the items must follow are in [[collections]].
- `Count` is a read-only property, written without parentheses: `seen.Count`.
- The word `Set` has a second meaning. Inside a `Property` declaration, `Set` starts the setter, the code that runs when the program assigns a value to the property. It is a contextual word, not a keyword, and it has no meaning elsewhere:

```syntax
Property name As type
    Get
        *statements*
    End Get
    Set(value As type)
        *statements*
    End Set
End Property
```

The setter takes exactly one parameter. The accessors are taught in [[classes]], and the declaration itself is [[Property]].

#### Example
```basic
' A Set keeps each word once, in the order the words first appear
Dim seen As New Set(Of String)
For Each word In {"to", "be", "or", "not", "to", "be"}
    If seen.Add(word) Then Print "new: "; word
Next
Print "distinct words:"; seen.Count
Print "has or: " & seen.Contains("or")
```
```output
new: to
new: be
new: or
new: not
distinct words: 4
has or: True
```

#### See also
[[Stack]] · [[Map]] · [[List]] · [[collections]] · [[generics]]

### Set.New {#cls-set-new}

```syntax
Dim name As New Set(Of T)
```

Creates an empty set. `New` is the constructor, and it stands in the `Dim` that declares the set.

#### Parameters
None.

#### Returns
A new `Set(Of T)` with no items.

#### Errors
None.

#### Remarks
- `New` takes no arguments. The only thing written after the class name is the type parameter.

#### Example
```basic
' A new set starts empty
Dim seen As New Set(Of String)
Print "items:"; seen.Count
```
```output
items: 0
```

#### See also
[[Set]] · [[New]] · [[generics]]

### Set.Add {#cls-set-add}

```syntax
name.Add(item) As Boolean
```

Adds *item* to the set when it is not there yet.

#### Parameters
- *item* — the value to add, of type *T*.

#### Returns
A `Boolean`: `True` when *item* was added, and `False` when the set already held it.

#### Errors
None.

#### Remarks
- The return value tells the program whether the item was new, so `If seen.Add(word) Then` counts each distinct word once.

#### Example
```basic
Dim seen As New Set(Of String)
Print "to: " & seen.Add("to") & ", again: " & seen.Add("to")
```
```output
to: True, again: False
```

#### See also
[[Set]] · [[Set.Contains]] · [[Set.Remove]]

### Set.Clear {#cls-set-clear}

```syntax
name.Clear()
```

Removes every item from the set. The set stays usable.

#### Parameters
None.

#### Returns
None.

#### Errors
None.

#### Remarks
- After `Clear`, [[Set.Count]] is 0.

#### Example
```basic
Dim seen As New Set(Of Integer)
Print "added "; seen.Add(4)
seen.Clear()
Print "count after Clear:"; seen.Count
```
```output
added True
count after Clear: 0
```

#### See also
[[Set]] · [[Set.Count]]

### Set.Contains {#cls-set-contains}

```syntax
name.Contains(item) As Boolean
```

Tells whether *item* is in the set.

#### Parameters
- *item* — the value to look for, of type *T*.

#### Returns
A `Boolean`: `True` when the set holds *item*, otherwise `False`.

#### Errors
None.

#### Remarks
- `Contains` does not change the set.

#### Example
```basic
Dim primes As New Set(Of Integer)
primes.Add(2)
primes.Add(3)
Print "has 3: " & primes.Contains(3) & ", has 4: " & primes.Contains(4)
```
```output
has 3: True, has 4: False
```

#### See also
[[Set]] · [[Set.Add]] · [[Set.Remove]]

### Set.Count {#cls-set-count}

```syntax
name.Count
```

The number of items in the set, as an `Integer`.

#### Parameters
None. `Count` is a read-only property, so it is written without parentheses.

#### Returns
An `Integer`.

#### Errors
None.

#### Remarks
- `Count` goes down when [[Set.Remove]] takes an item out, and it goes to 0 after [[Set.Clear]].

#### Example
```basic
Dim colors As New Set(Of String)
colors.Add("red")
colors.Add("red")
colors.Add("blue")
Print "distinct:"; colors.Count
```
```output
distinct: 2
```

#### See also
[[Set]] · [[Set.Add]] · [[Set.Clear]]

### Set.Remove {#cls-set-remove}

```syntax
name.Remove(item) As Boolean
```

Takes *item* out of the set when it is there.

#### Parameters
- *item* — the value to remove, of type *T*.

#### Returns
A `Boolean`: `True` when *item* was in the set and is now removed, and `False` when it was not there.

#### Errors
None.

#### Remarks
- Removing an item that is not in the set is not an error. It returns `False`.

#### Example
```basic
Dim seen As New Set(Of String)
seen.Add("or")
Print seen.Remove("or") & " " & seen.Remove("or")
```
```output
True False
```

#### See also
[[Set]] · [[Set.Add]] · [[Set.Contains]]

### Set.ToList {#cls-set-tolist}

```syntax
name.ToList() As List(Of T)
```

Returns the items of the set as a new `List(Of T)`, in the order they were first added.

#### Parameters
None.

#### Returns
A `List(Of T)` that holds every item once. The list is a copy, so changing it does not change the set.

#### Errors
None.

#### Remarks
- Use `ToList` to loop over the items in insertion order with `For Each`, or to sort them with [[List.Sort]].

#### Example
```basic
Dim seen As New Set(Of String)
seen.Add("to")
seen.Add("be")
seen.Add("to")
For Each word In seen.ToList()
    Print word
Next
```
```output
to
be
```

#### See also
[[Set]] · [[List]] · [[For]] · [[collections]]

## SetAlpha {#ref-setalpha}

{{signatures SetAlpha}}

Sets the opacity of all later drawing. An opacity of 1 draws solid colour, and 0 draws nothing. The setting stays until the next `SetAlpha` call. Pictures that are already drawn do not change.

#### Parameters
- *a* — the opacity, a `Double` from 0 to 1. A value below 0 counts as 0, and a value above 1 counts as 1. Not-a-number gives 1.

#### Returns
None.

#### Errors
None. Out-of-range values are clamped, not refused.

#### Remarks
- Combine `SetAlpha` with [[SetBlend]] to choose how translucent colours mix with the picture underneath.
- The opacity starts at 1 for every run.
- Transparency is taught with the drawing commands in [[drawing-commands]].

#### Example
```basic graphics frames=1 title="Two translucent circles"
' Half-transparent circles overlap and show the colour underneath
Screen 320, 180
Cls RGB(16, 24, 48)
SetAlpha 0.5
Circle 130, 90, 60, RGB(255, 80, 80)
Circle 190, 90, 60, RGB(80, 160, 255)
```

#### See also
[[SetBlend]] · [[Circle]] · [[Rect]] · [[drawing-commands]]

## SetBlend {#ref-setblend}

{{signatures SetBlend}}

Sets the blend mode of all later drawing. The mode decides how each new colour combines with the colour already on the screen.

#### Parameters
- *mode* — an `Integer`: 0 for normal drawing, which replaces the colour underneath; 1 for add, which adds the new colour to the colour underneath; or 2 for multiply, which multiplies the two colours and so darkens the picture.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *mode* is not 0, 1 or 2. The blend mode is then unchanged. See [[rt5]].

#### Remarks
- The mode starts as normal, and it stays until the next `SetBlend`.
- Add brightens where shapes overlap. Multiply darkens.
- [[SetAlpha]] sets the opacity, and the two settings work together.

#### Example
```basic graphics frames=1 title="Add and multiply"
' Add brightens where the circles overlap; multiply darkens the rectangle
Screen 320, 180
Cls RGB(16, 24, 48)
SetBlend 1
Circle 120, 90, 50, RGB(200, 60, 0)
Circle 160, 90, 50, RGB(0, 120, 200)
SetBlend 2
Rect 200, 40, 90, 100, RGB(255, 160, 0)
SetBlend 0
```

A mode outside 0 to 2 is a runtime error.

```basic runtime-error=5
' Blend modes are 0, 1 and 2 only
SetBlend 3
```

#### See also
[[SetAlpha]] · [[Rect]] · [[Circle]] · [[drawing-commands]]

## SetFPS {#ref-setfps}

{{signatures SetFPS}}

Limits how often [[Flip]] shows a new frame to *n* frames per second. Zero removes the limit, so frames come at the rate of the display.

#### Parameters
- *n* — the frame limit, an `Integer` from 0 to 1000. Zero means the display rate.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *n* is below 0 or above 1000. See [[rt5]].

#### Remarks
- The limit applies to [[Flip]]. When a frame is ready early, `Flip` waits until its time comes.
- On a real display, [[DeltaTime]] reports the time that the frames really took, so a limit lengthens them.
- In a run without a display, such as the examples of this handbook, `SetFPS` only checks its value. Every frame there counts as 1/60 second.

#### Example
```basic
' SetFPS limits Flip; a run without a display only checks the value
SetFPS 30
Print "frame rate limit set"
SetFPS 0
Print "limit removed"
```
```output
frame rate limit set
limit removed
```

```basic runtime-error=5
' The limit must be between 0 and 1000 frames per second
SetFPS 1001
```

#### See also
[[Flip]] · [[DeltaTime]] · [[FixedStep]] · [[time]]

## SetFrames {#ref-setframes}

{{signatures SetFrames}}

Splits an image into frames of *frameW* by *frameH* pixels. The frames are taken row by row from the top left corner, and they are numbered from 0. [[DrawSprite]] draws one frame by its number.

#### Parameters
- *img* — a handle that [[CreateImage]] or [[LoadImage]] returned.
- *frameW* — the frame width in pixels, from 1 up to the width of the image.
- *frameH* — the frame height in pixels, from 1 up to the height of the image.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not a live image, or when *frameW* or *frameH* is outside its range. The image keeps its earlier split. See [[rt5]].

#### Remarks
- The number of frames is `(width \ frameW) * (height \ frameH)`, where `\` is whole-number division. Parts of the image that do not fill a whole frame at the right or the bottom edge are not counted.
- A new `SetFrames` call splits the image again. It does not change the pixels.
- [[DrawSprite]] raises runtime error 5 for a frame number outside the range from 0 to the frame count minus 1.

#### Example
```basic
' A 64 by 32 image cut into 16 by 16 frames has 8 frames, numbered 0 to 7
Dim sheet As Integer = CreateImage(64, 32)
SetFrames sheet, 16, 16
DrawSprite sheet, 8, 8, 0, 1, 7
Print "frame 7 drawn"
```
```output
frame 7 drawn
```

```basic runtime-error=5
' Frame 8 does not exist in a sheet of 8 frames
Dim sheet As Integer = CreateImage(64, 32)
SetFrames sheet, 16, 16
Print "drawing frame 8"
DrawSprite sheet, 8, 8, 0, 1, 8
```
```output
drawing frame 8
```

#### See also
[[DrawSprite]] · [[CreateImage]] · [[LoadImage]] · [[ImageWidth]] · [[images]]

## SetPixel {#ref-setpixel}

{{signatures SetPixel}}

Sets one pixel of an image to a colour. A negative colour makes the pixel transparent. [[PSet]] does the same job on the screen.

#### Parameters
- *img* — a handle that [[CreateImage]] or [[LoadImage]] returned.
- *x*, *y* — the pixel, counted from 0 at the top left corner.
- *color* — the colour as an `Integer` in the form `&HRRGGBB` (see [[RGB]]). A negative value makes the pixel transparent. Any other value is masked to its 24 colour bits, so the bits above them are ignored.

#### Returns
None.

#### Errors
- Runtime error 5 (Illegal function call) when *img* is not a live image. See [[rt5]].
- A pixel outside the image is ignored, and it raises no error.

#### Remarks
- A new image is transparent everywhere. [[GetPixel]] reports a transparent pixel as -1.
- Use `SetPixel` to build pictures in code. Use [[PSet]] to draw on the screen.

#### Example
```basic
' Set two pixels of a 4 by 4 image and read them back
Dim pic As Integer = CreateImage(4, 4)
SetPixel pic, 1, 1, RGB(255, 0, 0)
SetPixel pic, 2, 2, -1
SetPixel pic, 9, 9, RGB(0, 0, 255)
Print GetPixel(pic, 1, 1)
Print GetPixel(pic, 2, 2)
Print GetPixel(pic, 0, 0)
Print GetPixel(pic, 9, 9)
```
```output
 16711680
-1
-1
-1
```

```basic runtime-error=5
' Handle 0 is never a live image
SetPixel 0, 0, 0, RGB(0, 0, 0)
```

#### See also
[[GetPixel]] · [[PSet]] · [[RGB]] · [[CreateImage]] · [[images]]

## Sgn {#ref-sgn}

{{signatures Sgn}}

Returns the sign of *x*: -1 for a negative number, 0 for zero and 1 for a positive number.

#### Parameters
- *x* — the number. It may be an `Integer`, `Long`, `Single` or `Double`.

#### Returns
An `Integer`, whatever the type of *x*. `Sgn(2.5)` is 1.

#### Errors
None.

#### Remarks
- `Sgn` of not-a-number is 0.
- [[Abs]] gives the size of a number, and `Sgn` gives its direction.

#### Example
```basic
' Sgn gives the sign as an Integer, whatever the number type
Print Sgn(-7)
Print Sgn(0)
Print Sgn(2.5)
```
```output
-1
 0
 1
```

#### See also
[[Abs]] · [[Int]] · [[Fix]] · [[math]]

## Shared {#ref-shared}

*Keyword*

```syntax
Dim Shared name [As type] [= value]
[Public | Private | Protected] Shared member
```

Marks a variable as shared, or a class member as shared. A `Dim Shared` variable is a global. A `Shared` class member exists once for the whole class, not once per object.

#### Parameters
- *name* — the variable, declared as with [[Dim]].
- *member* — a field, a property, a `Sub` or `Function`, or an operator. Operators are always shared.

#### Returns
None.

#### Errors
- [[WB2209]] when a `Shared` member uses `Me` or an instance member, because it has no object to reach.
- [[WB2214]] when a modifier is not allowed on the member, for example `Shared Sub New`.
- A `Shared` initializer in a generic class is not supported in this build.

#### Remarks
- At the top level of a program, `Dim Shared` and `Dim` declare the same kind of variable: a global that every procedure can read and write. The first example shows this.
- A `Shared` field or property is reached through the class name or through an object. `Ticket.Issued` and `a.Issued` read the same variable.
- A `Shared` method runs without an object, so it has no `Me`. Call it through the class name, as in `Ticket.Remaining()`.
- The initializer of a `Shared` field runs where the class declaration stands in the program.
- Enum members are always shared constants.
- Classes are taught in [[classes]], and procedures in [[procedures]].

#### Example
```basic
' Dim Shared at the top level: the variable is visible in every procedure
Dim Shared label As String = "sum"
Dim total As Integer
Sub Add(n As Integer)
    total += n
End Sub
Sub Report()
    Print label; "="; total
End Sub
Add 3
Add 4
Report
```
```output
sum= 7
```

A `Shared` field exists once for the class, however many objects the program makes.

```basic
' Shared fields and methods belong to the class; each object has its own Number
Class Ticket
    Public Shared Issued As Integer = 100
    Public Number As Integer
    Sub New()
        Issued += 1
        Number = Issued
    End Sub
    Public Shared Function Remaining() As Integer
        Return 103 - Issued
    End Function
End Class
Print "start " & Ticket.Issued & " left " & Ticket.Remaining()
Dim a As New Ticket
Dim b As New Ticket
Print a.Number & " " & b.Number & " left " & Ticket.Remaining()
```
```output
start 100 left 3
101 102 left 1
```

> [!QBASIC]
> QBasic needs `DIM SHARED` at the top of the module so that a `SUB` can see a module variable. WasBas procedures see every top-level variable without it, as the first example shows.

#### See also
[[Dim]] · [[Static]] · [[Class]] · [[Me]] · [[classes]]

## Sin {#ref-sin}

{{signatures Sin}}

Returns the sine of *x*. The angle is in radians, so a full turn is 2 times pi.

#### Parameters
- *x* — the angle in radians, a `Double`. An `Integer` or `Single` is converted to `Double`.

#### Returns
A `Double` from -1 to 1.

#### Errors
None.

#### Remarks
- WasBas has no built-in constant for pi. Write one yourself, for example `Const Pi = 3.14159265358979`, and convert degrees with `deg * Pi / 180`.
- The other trigonometric functions are [[Cos]], [[Tan]] and [[Atn]].

#### Example
```basic
' Sin of 0 is exactly 0; Sin of 0.5 is about 0.479
Print Sin(0)
Print (Sin(0.5) > 0.47) And (Sin(0.5) < 0.48)
```
```output
 0
True
```

#### See also
[[Cos]] · [[Tan]] · [[Atn]] · [[Sqr]] · [[math]]

## Single {#ref-single}

*Type*

```syntax
Single
```

The `Single` type holds a 32-bit floating-point number. A `Single` keeps about seven significant decimal digits, which is less precision than a [[Double]] keeps.

#### Remarks
- Declare a variable with `Dim x As Single`. Write a literal as a `Single` with the suffix `!`, as in `0.1!`. Convert a value with [[CSng]].
- A `Single` prints with the fewest digits, up to nine, that still identify its value. A `Single` prints in plain notation for exponents from -5 to 7, and in E notation outside that range.
- A `Double` prints with the shortest digits that identify its value, in plain notation for exponents from -5 to 15.
- Storing a `Single` in a `Double` keeps its rounded value, so the extra digits show. The example shows this.
- Types are taught in [[types]].

#### Example
```basic
' A Single keeps about seven digits, so 0.1 read back as a Double shows its rounding
Dim tenth As Single = 0.1!
Dim wide As Double = tenth
Dim big As Single = 123456789
Print tenth
Print wide
Print big
```
```output
 0.1
 0.10000000149011612
 1.2345679E+8
```

#### See also
[[Double]] · [[Integer]] · [[CSng]] · [[Str]] · [[types]]

## Sleep {#ref-sleep}

{{signatures Sleep}}

Waits for *ms* milliseconds, then goes on with the next statement. Without an argument, `Sleep` waits until a key is pressed.

#### Parameters
- *ms* — the wait in milliseconds, an `Integer`. The default is -1, which waits for a key. Zero returns at once. Any negative number waits for a key, as -1 does.

#### Returns
None.

#### Errors
None.

#### Remarks
- In a browser, a sleep waits in real time, and the rest of the program and the page keep running meanwhile. A sleep of 200 milliseconds or more shows the program as sleeping in the IDE.
- A key press ends a `Sleep` that waits for a key. The key is not used up, so [[InKey]] can still read it.
- In a run without a display, such as the examples of this handbook, `Sleep` does not wait. It moves the clock that [[Timer]] reads forward by *ms*. A `Sleep` without a number returns at once there.
- `Sleep` is not a frame timer. For animation, call [[Flip]] once per frame, and use [[DeltaTime]] or [[FixedStep]] (see [[time]]).

#### Example
```basic
' Sleep 1500 moves the program's clock forward by 1.5 seconds
Sleep 1500
Print Timer
Sleep 250
Sleep 250
Print Timer
```
```output
 1.5
 2
```

A `Sleep` without a number waits for a key in a browser. The handbook's runs do not wait, so the program goes on at once.

```basic
Print "before"
Sleep
Print "after"
```
```output
before
after
```

> [!QBASIC]
> QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.

#### See also
[[Timer]] · [[Millisecs]] · [[Flip]] · [[InKey]] · [[time]]

## Sound {#ref-sound}

{{signatures Sound}}

Queues a tone of *freq* hertz that plays for *ms* milliseconds with the wave shape *wave*. Tones play one after another. `Sound` returns at once, so the program does not wait for the tone to end.

#### Parameters
- *freq* — the frequency in hertz, a `Double`. Zero is a rest, which is silence for *ms* milliseconds. Any other value must be from 20 to 20000.
- *ms* — the length in milliseconds, an `Integer` from 1 to 10000.
- *wave* — the wave shape, an optional `Integer` from 0 to 3. The default is 0: 0 is square, 1 is triangle, 2 is sine and 3 is sawtooth.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *freq* is neither 0 nor from 20 to 20000, when *ms* is outside 1 to 10000, or when *wave* is outside 0 to 3. The tone is not queued. See [[rt5]].

#### Remarks
- A tone is not a sound handle. It needs no [[LoadSound]] and no [[FreeSound]].
- [[Beep]] queues a tone of 800 hertz for 250 milliseconds.
- In a run without a display, the arguments are checked, and no sound plays.
- [[PlaySound]] plays a sound effect from the project instead, with its own volume, pan and pitch.

#### Example
```basic
' Queue four tones, one after another; the program does not wait for them
Sound 440, 300
Sound 660, 300, 2
Sound 0, 100
Sound 880, 300, 3
Print "queued"
```
```output
queued
```

> [!QBASIC]
> QBasic's `SOUND` takes its length in clock ticks, not milliseconds, and it has no wave argument. WasBas's `Sound` takes milliseconds and the optional wave.

#### See also
[[Beep]] · [[PlaySound]] · [[LoadSound]] · [[sound]]

## Space {#ref-space}

{{signatures Space}}

Returns a string of *n* spaces. `Space$` is an alias that returns the same text.

#### Parameters
- *n* — the number of spaces, an `Integer`.

#### Returns
A `String` of *n* characters. `Space(0)` is the empty string.

#### Errors
- Runtime error 5 (Illegal function call) when *n* is negative. See [[rt5]].
- Runtime error 7 (Out of memory) when *n* is more than 16777216, the longest string a program can make. See [[rt7]].

#### Remarks
- `Space(n)` is the same as `String(n, 32)`, because code unit 32 is the space. See [[String]].
- Use `Space` to pad text to a column width, as the example does.

#### Example
```basic
' Space pads a label to a fixed width
Dim label As String = "Score"
Print "[" & Space(3) & label & "]"
Print "[" & Space$(0) & "]"
```
```output
[   Score]
[]
```

```basic runtime-error=5
' A negative count of spaces is an illegal function call
Dim count As Integer = -1
Print "before"
Print Space(count)
```
```output
before
```

#### See also
[[String]] · [[Len]] · [[Str]] · [[strings]]

## Sqr {#ref-sqr}

{{signatures Sqr}}

Returns the square root of *x*.

#### Parameters
- *x* — the number to take the root of, a `Double`. An `Integer` is converted to `Double`.

#### Returns
A `Double`. The root of 16 is the `Double` 4.

#### Errors
Runtime error 5 (Illegal function call) when *x* is negative or not a number. See [[rt5]].

#### Remarks
- `Sqr(0)` is 0.
- Test a number for being negative before you take its root, so that the program never raises the error.

#### Example
```basic
' The root of 16 is exact; the root of 2 is between 1.41 and 1.42
Print Sqr(16)
Print (Sqr(2) > 1.41) And (Sqr(2) < 1.42)
```
```output
 4
True
```

```basic runtime-error=5
' The root of a negative number is not a real number
Dim x As Double = -4
Print Sqr(x)
```

#### See also
[[Sin]] · [[Abs]] · [[Int]] · [[math]]

## Stack {#cls-stack}

```syntax
Dim name As New Stack(Of T)
```

`Stack(Of T)` is a prelude class: a last-in, first-out collection. [[Stack.Push]] puts an item on top. [[Stack.Pop]] takes the top item off. [[Stack.Peek]] reads the top item and leaves it in place.

The stack keeps its items in an array that grows as needed. [[Stack.Push]] and [[Stack.Pop]] take constant time, except that when the array has to grow, a push copies the stored items into the larger array.

#### Parameters
The class is generic. *T* is the type of the items, as in `Stack(Of String)`.

#### Returns
None.

#### Errors
None of its own. The members listed below describe their errors.

#### Remarks
- The item pushed last is the first one popped.
- A stack grows as items are pushed. Popping lowers [[Stack.Count]] but does not give back the memory of the array.
- [[collections]] teaches the collection classes.

#### Example
```basic
' A stack returns the last item pushed first
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
plates.Push("blue")
Print "top " & plates.Peek() & " size " & plates.Count
Dim popped As String
Do While plates.Count > 0
    popped &= " " & plates.Pop()
Loop
Print "popped" & popped
```
```output
top blue size 3
popped blue green red
```

#### See also
[[Queue]] · [[List]] · [[Set]] · [[collections]] · [[generics]]

### Stack.New {#cls-stack-new}

```syntax
Dim name As New Stack(Of T)
```

Creates an empty stack. `New` is the constructor, and it stands in the `Dim` that declares the stack.

#### Parameters
None.

#### Returns
A new `Stack(Of T)` with no items.

#### Errors
None.

#### Remarks
- A new stack has a [[Stack.Count]] of 0.

#### Example
```basic
' A new stack is empty
Dim plates As New Stack(Of String)
Print "size:"; plates.Count
```
```output
size: 0
```

#### See also
[[Stack]] · [[New]] · [[generics]]

### Stack.Clear {#cls-stack-clear}

```syntax
name.Clear()
```

Removes every item from the stack. The stack stays usable.

#### Parameters
None.

#### Returns
None.

#### Errors
None.

#### Remarks
- After `Clear`, [[Stack.Count]] is 0.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Clear()
Print "size:"; plates.Count
```
```output
size: 0
```

#### See also
[[Stack]] · [[Stack.Count]]

### Stack.Count {#cls-stack-count}

```syntax
name.Count
```

The number of items on the stack, as an `Integer`.

#### Parameters
None. `Count` is a read-only property, so it is written without parentheses.

#### Returns
An `Integer`.

#### Errors
None.

#### Remarks
- `Count` goes up with each [[Stack.Push]] and down with each [[Stack.Pop]].

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("blue")
Print "items:"; plates.Count
```
```output
items: 2
```

#### See also
[[Stack]] · [[Stack.Push]] · [[Stack.Pop]]

### Stack.Peek {#cls-stack-peek}

```syntax
name.Peek() As T
```

Returns the top item without taking it off the stack.

#### Parameters
None.

#### Returns
A value of type *T*: the item pushed last that has not been popped.

#### Errors
Runtime error 5 (Illegal function call) when the stack is empty. See [[rt5]].

#### Remarks
- `Peek` does not change the stack, so [[Stack.Count]] stays the same.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
Print "top: "; plates.Peek()
Print "size:"; plates.Count
```
```output
top: green
size: 2
```

#### See also
[[Stack]] · [[Stack.Pop]] · [[Stack.Push]]

### Stack.Pop {#cls-stack-pop}

```syntax
name.Pop() As T
```

Takes the top item off the stack and returns it.

#### Parameters
None.

#### Returns
A value of type *T*: the item that was on top.

#### Errors
Runtime error 5 (Illegal function call) when the stack is empty. See [[rt5]].

#### Remarks
- Each `Pop` lowers [[Stack.Count]] by one.
- Test [[Stack.Count]] before popping when the stack might be empty.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
Print plates.Pop()
Print plates.Pop()
```
```output
green
red
```

```basic runtime-error=5
' Pop on an empty stack is illegal
Dim plates As New Stack(Of String)
Print "about to pop"
Print plates.Pop()
```
```output
about to pop
```

#### See also
[[Stack]] · [[Stack.Peek]] · [[Stack.Push]]

### Stack.Push {#cls-stack-push}

```syntax
name.Push(item)
```

Puts *item* on top of the stack.

#### Parameters
- *item* — the value to push, of type *T*.

#### Returns
None.

#### Errors
None.

#### Remarks
- Pushing grows the stack when its array is full. The growth copies the stored items, as the class overview describes.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
Print "size:"; plates.Count
```
```output
size: 2
```

#### See also
[[Stack]] · [[Stack.Pop]] · [[Stack.Peek]]

## static {#ref-static}

*Statement*

```syntax
Static *name* [As *type*] [= *constant*]
```

Declares a local variable of a [[Sub]] or a [[Function]] that keeps its value from one call to the next. Its initial value is a constant, and it is set once, when the program starts.

#### Parameters
- *name* — the variable name. The variable is local to the procedure in which it stands.
- *type* — the type of the variable. It may be left out when *constant* gives one.
- *constant* — the initial value, a constant expression such as `100`, or a name made with [[Const]].

#### Errors
- [[WB2016]] when `Static` stands outside a `Sub` or `Function`.
- [[WB2112]] when the initial value is not a constant expression.
- [[WB2009]] when neither *type* nor *constant* is given.

#### Remarks
- Without an initial value, the variable starts with the default value of its type: 0, the empty string or `False`.
- Each procedure has its own static variables. Two procedures that each declare a `Static` of the same name keep separate values.
- A recursive call uses the same static variable, because the variable belongs to the procedure and not to one call.
- A static variable keeps its value for the whole run. Use [[Dim]] for a variable that starts again on every call.
- Procedures are taught in [[procedures]].

#### Example
```basic
' Static locals keep their values between calls
Function NextId() As Integer
    Static counter As Integer = 100
    counter += 1
    Return counter
End Function
Sub Tick()
    Static n As Integer
    n += 1
    Print "tick"; n
End Sub
Print NextId(); NextId(); NextId()
Tick
Tick
```
```output
 101 102 103
tick 1
tick 2
```

> [!QBASIC]
> QBasic's `STATIC` takes no initial value, so the program sets the value on the first call. WasBas takes a constant as the initial value.

#### See also
[[Dim]] · [[Shared]] · [[Sub]] · [[Function]] · [[procedures]]

## Step {#ref-step}

*Keyword*

```syntax
For *counter* = *start* To *end* Step *step*
    *statements*
Next
```

`Step` is a keyword of [[For]]. It sets the amount by which *counter* changes after each pass. It is optional, and it follows the *end* value.

#### Parameters
- *step* — the amount to add to the counter after each pass. It is evaluated once, before the first pass, and converted to the type of the counter. Without `Step`, the amount is 1.

#### Errors
None of its own. A `Step` of 0 is not an error, but it never ends the loop (see the remarks).

#### Remarks
- A negative *step* counts down. The loop then runs while the counter is at least *end*.
- A fractional *step* is allowed when the counter is a `Single` or a `Double`.
- `Step 0` never moves the counter, so the loop runs forever unless *start* is already past *end*.
- The rest of the loop's rules, including the value of the counter after `Next`, are in [[For]].

#### Example
```basic
' Step counts down by 2, then goes up by 0.5 with a Double counter
Dim n As Integer
For n = 10 To 0 Step -2
    Print n;
Next
Print
Dim x As Double
For x = 0 To 1 Step 0.5
    Print x;
Next
Print
```
```output
 10 8 6 4 2 0
 0 0.5 1
```

#### See also
[[For]] · [[To]] · [[Next]] · [[loops]]

## Stop {#ref-stop}

*Statement*

```syntax
Stop
```

`Stop` is a statement of the language, but this build generates no code for it. It does not pause the program, and it does not end it. The program goes on with the next statement.

#### Parameters
None.

#### Errors
None.

#### Remarks
- The parser accepts `Stop` wherever a statement can stand, and the checker reports nothing for it. The code generator emits no instructions for it, so a `Stop` costs nothing when the program runs.
- The IDE's Stop button, with the Shift+F5 key, ends a run. That is a command of the IDE, not this statement.
- To end a program, use [[End]]. The program structure is taught in [[structure]].

#### Example
```basic
' Stop does nothing in this build; the program runs to the end
Print "one"
Stop
Print "two"
```
```output
one
two
```

> [!QBASIC]
> In QBasic, `STOP` halts the program and returns to the editor. WasBas's `Stop` does nothing, so a program that must halt uses [[End]].

#### See also
[[End]] · [[structure]]

## StopSound {#ref-stopsound}

{{signatures StopSound}}

Stops every voice of the sound *snd* that is playing. The sound stays loaded, so [[PlaySound]] can start it again. To release the sound, use [[FreeSound]].

#### Parameters
- *snd* — a handle that [[LoadSound]] returned.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *snd* is not a live sound: 0, a number that was never returned, or a sound that has been freed. See [[rt5]].

#### Remarks
- A sound can play several times at once, and each playing copy is a voice. `StopSound` stops all of them.
- When nothing is playing, `StopSound` does nothing and raises no error.

#### Example
```basic runtime-error=5
' Handle 0 is never a live sound
Print "stopping"
StopSound 0
```
```output
stopping
```

The next program needs a sound file, so the handbook does not run it. The file `assets/hit.wav` must be in the project.

```basic no-run
' Start a sound effect, let it play for half a second, then stop it
Dim hit As Integer = LoadSound("assets/hit.wav")
PlaySound hit
Sleep 500
StopSound hit
Print "stopped; the sound is still loaded"
```

#### See also
[[PlaySound]] · [[LoadSound]] · [[FreeSound]] · [[Sound]]

## Str {#ref-str}

{{signatures Str}}

Converts a number or a Boolean to text. `Str$` is an alias that returns the same text.

#### Parameters
- *x* — the value to convert: an `Integer`, `Long`, `Single`, `Double` or `Boolean`.

#### Returns
A `String`. `Str(True)` is `"True"`, and `Str(False)` is `"False"`.

#### Errors
None.

#### Remarks
- The text has no leading space. [[Print]] writes a space before a positive number, so `Print 5` shows ` 5`, while `Str(5)` is `"5"`.
- A negative number starts with a minus sign.
- A `Single` is written with the digits described in [[Single]]. A `Double` is written with the shortest digits that identify it.
- To read text back as a number, use [[Val]]. [[String]] makes text from a character code, not from a number.

#### Example
```basic
' Str gives text without the leading space that Print adds
Print "[" & Str(42) & "]"
Print "[" & Str(-3.5) & "]"
Print Str(True) & " " & Str(False)
Dim wide As Double = 1
Print "[" & Str(wide / 8) & "]"
```
```output
[42]
[-3.5]
True False
[0.125]
```

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.

#### See also
[[Val]] · [[Print]] · [[Single]] · [[String]] · [[strings]]

## String {#ref-string}

{{signatures String}}

Returns a string of *n* copies of one character. `String$` is an alias that returns the same text.

#### Parameters
- *n* — the number of characters, an `Integer`.
- *code* — the character, as a UTF-16 code unit from 0 to 65535. The overload with *code* takes an `Integer`.
- *s* — a `String` whose first code unit is repeated. The overload with *s* takes a `String`, and only its first code unit is used.

#### Returns
A `String` of *n* code units. `String(0, 65)` is the empty string.

#### Errors
- Runtime error 5 (Illegal function call) when *n* is negative, when *code* is outside 0 to 65535, or when *s* is empty. See [[rt5]].
- Runtime error 7 (Out of memory) when *n* is more than 16777216. See [[rt7]].

#### Remarks
- A code unit is one unit of UTF-16. Most characters are one unit, and characters beyond the basic plane take two. [[Len]] counts in the same units.
- [[Chr]] returns a one-character string for a code, and [[Asc]] returns the code of the first character.
- [[Space]] is the same as `String` with the code 32.

#### Example
```basic
' String repeats a code unit, or the first unit of a text
Print String(5, 42)
Print String(3, "ab")
Print "[" & String$(0, 65) & "]"
```
```output
*****
aaa
[]
```

#### See also
[[Space]] · [[Chr]] · [[Asc]] · [[Len]] · [[strings]]

## Sub {#ref-sub}

*Statement*

```syntax
[{Public | Private}] Sub *name*[(Of *T*, ...)][([*parameter*, ...])]
    *statements*
End Sub
```

Declares a procedure that runs statements and returns no value. Call it by its name, with the arguments after the name and no parentheses, as in `Greet "Ada", 2`.

#### Parameters
- *name* — the name of the Sub. Inside a [[Class]], `Sub New` is the constructor, as taught in [[New]].
- *T* — the type parameters of a generic Sub that stands at the top level of the program.
- *parameter* — `[Optional] [ByVal | ByRef] name[()] As type [= default]`. Parameters are [[ByVal]] unless they are marked [[ByRef]], and an [[Optional]] parameter needs a constant default.

#### Returns
None. A `Sub` has no `As` clause. Use [[Function]] to return a value.

#### Errors
- [[WB2005]] when the call of a Sub is used as a value.
- [[WB1019]] when a Sub is declared inside another procedure or inside a block of statements.
- Runtime error 28 (Out of stack space) when calls nest too deeply, for example when a Sub calls itself without an end. A program cannot catch this error with [[Try]]. See [[rt28]].

#### Remarks
- A Sub can stand anywhere in the file. It runs only when it is called, and it may call itself.
- `Exit Sub` ends the Sub early. A [[Return]] with no value does the same.
- In a module other than the main file, `Public Sub` makes the Sub visible to the other files of the program.
- Inside a [[Class]] or a [[Type]], a Sub is a method.
- `Sub(...)` written inside an expression, with no name, is a lambda. Lambdas are taught in [[lambdas]].
- Procedures are taught in [[procedures]].

#### Example
```basic
' A Sub prints a line; the arguments follow its name without parentheses
Sub Greet(name As String, times As Integer)
    Dim i As Integer
    For i = 1 To times
        Print "Hello, "; name
    Next
End Sub
Greet "Ada", 2
Greet "Ben", 1
```
```output
Hello, Ada
Hello, Ada
Hello, Ben
```

#### See also
[[Function]] · [[Return]] · [[Exit]] · [[Static]] · [[Optional]] · [[ByRef]] · [[procedures]] · [[lambdas]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference s, Screen to Sub" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-19: Reference T, TAB to TypeOf

**Files:**
- Create: `documentation/wasbas-manual/en/ref/t.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference T**

File: `documentation/wasbas-manual/en/ref/t.md`
`````markdown
---
id: reference-t
title: TAB to TypeOf
summary: The keywords, builtins and constants from TAB to TypeOf, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with T, from the `TAB` constant to the
`TypeOf` operator. Each entry gives the form, the rules and an example. The statements `Try`, `Type` and `Throw` and
the operators `TypeOf` and `TryCast` belong to the exception and class features of [[exceptions]] and [[classes]].

## TAB {#ref-tab}

{{signatures TAB}}

The string that holds one horizontal tab character, the character with code 9. Use `TAB` in a string expression to put
a tab character into text.

#### Returns
A `String` of exactly one character.

#### Errors
None.

#### Remarks
- `TAB` is a constant, not a function. Write `TAB`, without parentheses.
- `Len(TAB)` is 1, and `Asc(TAB)` is 9.
- `Trim` removes spaces only, so a tab at either end of a string stays. See [[Trim]].
- The other string constants are [[CRLF]], [[LF]] and [[QUOTE]].

> [!QBASIC]
> QBasic's `TAB(n)` is a function that moves the print position to column *n* inside a `PRINT` statement. WasBas has
> no such function; `TAB` is a constant string that holds the tab character.

#### Example
```basic
' TAB is one character, the tab with code 9
Print "TAB holds " & Len(TAB) & " character with code " & Asc(TAB)
Print "Trim removes spaces but not TAB: " & Len(Trim(TAB & " x "))
```
```output
TAB holds 1 character with code 9
Trim removes spaces but not TAB: 3
```

#### See also
[[CRLF]] · [[LF]] · [[QUOTE]] · [[Asc]] · [[Trim]]

## Tan {#ref-tan}

{{signatures Tan}}

Returns the tangent of *x*, the ratio of the sine to the cosine of the angle *x*. The angle is given in radians, not
degrees.

#### Parameters
- *x* — the angle in radians, as a `Double`.

#### Returns
A `Double`.

#### Errors
None. `Tan` raises no error for any value; near an angle of 90 degrees (Pi divided by 2) the result grows very large.

#### Remarks
- `Tan(0)` is 0.
- WasBas has no `Pi` constant. `Atn(1) * 4` gives Pi, so `Atn(1) * 4 / 180` converts one degree to radians.
- `Atn` is the inverse function: for an angle between minus and plus Pi divided by 2, `Atn(Tan(x))` gives back *x*.
- The chapter [[math]] shows the other trigonometric functions with angles.

#### Example
```basic
' Tan(0) is 0, and the tangent of 0.5 radians rounds down to 546 thousandths
Print "Tan(0) = " & Tan(0)
Print "Tan(0.5) * 1000 rounded down = " & Int(Tan(0.5) * 1000)
```
```output
Tan(0) = 0
Tan(0.5) * 1000 rounded down = 546
```

#### See also
[[Atn]] · [[Sin]] · [[Cos]] · [[Sqr]] · [[math]]

## TextSize {#ref-textsize}

{{signatures TextSize}}

Sets the size of the text that [[DrawText]] writes on the graphics screen, in pixels. Until a program calls `TextSize`,
the size is 16 pixels.

#### Parameters
- *px* — the size of the text in pixels, from 6 to 128.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *px* is below 6 or above 128. The program stops.

#### Remarks
- The size applies to every later `DrawText` call until the next `TextSize`.
- `TextSize` changes only the text that `DrawText` draws. The text that `Print` writes to the console keeps its size.
- The size is given in pixels of the graphics screen, so a size of 32 gives larger text than a size of 16.
- `TextSize` takes effect when it runs. A `DrawText` call that comes before it keeps the size that was current then.
- The chapter [[text-graphics]] explains how to place and colour text.

#### Example
```basic graphics title="Three text sizes"
Screen 320, 150
Cls RGB(16, 24, 48)
TextSize 10
DrawText 10, 10, "Ten pixels", RGB(255, 255, 255)
TextSize 20
DrawText 10, 40, "Twenty pixels", RGB(255, 200, 0)
TextSize 32
DrawText 10, 80, "Thirty-two", RGB(120, 220, 255)
Flip
```

The picture shows three lines of text. Each line is drawn after the size that belongs to it was set.

```basic runtime-error=5
' A size of 4 is below the smallest size, so the program stops at TextSize
Print "before the error"
TextSize 4
Print "this line never runs"
```
```output
before the error
```

#### See also
[[DrawText]] · [[Screen]] · [[Color]] · [[text-graphics]]

## Then {#ref-then}

*Keyword*

```syntax
If *condition* Then
    *statements*
[ElseIf *condition* Then
    *statements*]
[Else
    *statements*]
End If

If *condition* Then *statements* [Else *statements*]
```

Ends the condition of an `If` statement and starts the code that runs when the condition is true. The block form
puts the statements on the lines below `Then`. The single-line form puts them on the same line.

#### Remarks
- `Then` is required in every `If` and every `ElseIf`. A missing `Then` is compile error [[WB1010]] ("Expected 'Then'").
- After `Then` at the end of a line, the statements of the block run on the following lines, up to the next `ElseIf`,
  `Else` or `End If`.
- In the single-line form, everything after `Then` on the line belongs to the `If`. A colon joins several statements, and
  `Else` on the same line starts the other branch.
- Write `Then` on the same line as the condition. A line break before `Then` is a missing `Then`.

#### Example
```basic
' Then starts the code of both single-line and block Ifs
Dim score As Integer = 72
If score >= 50 Then Print "pass" Else Print "fail"
If score >= 90 Then Print "excellent"
If score >= 60 Then
    Print "a good score"
End If
Print "score " & score
```
```output
pass
a good score
score 72
```

#### See also
[[If]] · [[ElseIf]] · [[Else]] · [[decisions]]

## Throw {#ref-throw}

*Statement*

```syntax
Throw [*exception*]
```

Raises an exception. The program then continues at the first `Catch` clause that matches, in this procedure or in the
calling procedures, and runs the `Finally` clauses on the way out. Without a `Catch` clause, the program stops.

#### Parameters
- *exception* — an object of the class [[Exception]] or of a class that inherits from it, such as `New Exception("text")`.
  Leave it out inside a `Catch` clause to raise again the exception that the clause caught.

#### Errors
- Compile error [[WB2402]] when `Throw` has no value and stands outside a `Catch` clause of its procedure.
- Compile error [[WB2401]] when *exception* is not an `Exception` or a class derived from it.
- Runtime error [[rt91]] (Object variable not set) when *exception* is `Nothing`.
- An exception that no clause catches ends the program. A [[RuntimeError]] ends it with its own number. Any other
  exception ends it with runtime error [[rt1000]] (Unhandled exception) and its message.

#### Remarks
- `Throw e` inside a `Catch` clause passes the same object on. An outer clause receives that very object, and `Is`
  reports that the two are the same object.
- A bare `Throw` in a `Catch` clause raises the caught exception again. Use it when the clause has printed a message or
  done its own cleanup, and the error must still go on to an outer `Try`.
- A class that inherits from `Exception` carries its own data. Its `Sub New` passes the message to the base class with
  `MyBase.New(text)`, as the chapter [[exceptions]] shows.
- `Throw` works in procedures too. When a procedure throws, it ends at once, and the caller's `Try` receives the
  exception.
- `Throw Nothing` is not a way to end a program. It raises runtime error 91 at the `Throw`.

> [!QBASIC]
> QBasic has no `Throw` statement and no exceptions; its errors go to an `ON ERROR` handler. `Throw` works as in Visual
> Basic .NET.

#### Example
```basic
' A function throws when the amount is too large; the caller catches it
Function Withdraw(balance As Integer, amount As Integer) As Integer
    If amount > balance Then Throw New Exception("not enough money")
    Return balance - amount
End Function

Try
    Print "left: " & Withdraw(50, 20)
    Print "left: " & Withdraw(50, 80)
Catch e As Exception
    Print "error: " & e.Message
End Try
```
```output
left: 30
error: not enough money
```

#### See also
[[Try]] · [[Catch]] · [[Finally]] · [[Exception]] · [[RuntimeError]] · [[exceptions]]

## Timer {#ref-timer}

{{signatures Timer}}

Returns the time as the number of seconds since midnight, with a fraction for the parts of a second.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- In a browser `Timer` reads the clock of the computer, so the value depends on the time of day.
- In a headless run, such as the handbook's checks, the clock is virtual. It starts at 0 and moves forward only when the
  program waits with [[Sleep]]. A test can therefore check the value exactly.
- To measure how long something takes, read `Timer` before and after it, and subtract the two values.
- For the time of each frame of a game, use [[DeltaTime]] or [[Millisecs]] instead. They count frames, not the clock.
- The chapter [[time]] explains the clock and the waiting functions.

#### Example
```basic
' Timer tells the time in seconds; Sleep moves the clock forward
Dim start As Double = Timer
Sleep 500
Print "waited " & (Timer - start) & " seconds"
```
```output
waited 0.5 seconds
```

#### See also
[[DeltaTime]] · [[Millisecs]] · [[Sleep]] · [[time]]

## To {#ref-to}

*Keyword*

```syntax
For *counter* = *start* To *end* [Step *step*]
Dim *name*(*low* To *high*) [As *type*]
ReDim [Preserve] *name*(*low* To *high*)
Case *low* To *high*
```

Separates the two ends of a range. In a `For` loop, `To` sits between the start value and the end value. In an array
bound, it sets the lowest and the highest index. In a `Select Case` clause, it gives a range of values.

#### Remarks
- In a `For` loop, the end value is included: `For n = 1 To 3` runs with 1, 2 and 3. The compiler reports a missing
  `To` as compile error [[WB1010]].
- In an array bound without `To`, the one number is the highest index, and the lowest index is 0. `Dim a(4)` has the
  indexes 0 to 4. Chapter [[arrays]] describes arrays.
- A `Case` range includes both of its ends. `Case 70 To 99` matches the values 70 and 99, and every value between them.

#### Example
```basic
' To joins the two ends of a range: in an array bound, in a loop and in Case
Dim days(1 To 3) As String
days(1) = "Mon"
days(2) = "Tue"
days(3) = "Wed"
Dim i As Integer
For i = 1 To 3
    Select Case i
        Case 1 To 2
            Print days(i) & " is early in the week"
        Case Else
            Print days(i) & " is later"
    End Select
Next
```
```output
Mon is early in the week
Tue is early in the week
Wed is later
```

#### See also
[[For]] · [[Dim]] · [[ReDim]] · [[Select]] · [[arrays]] · [[control-flow]]

## TouchCount {#ref-touchcount}

{{signatures TouchCount}}

Returns the number of touches on the screen at the moment the program reads it. A touch is a finger or a pen that
touches the screen of the browser.

#### Returns
An `Integer`.

#### Errors
None.

#### Remarks
- In a headless run, such as the handbook's checks, there is no touch. `TouchCount` is 0, and [[TouchX]] and [[TouchY]]
  return 0.
- In a browser, the touches are numbered in the order in which they started. Touch 1 is the one that started first and
  is still on the screen.
- The first touch also moves the pointer that [[MouseX]] and [[MouseY]] read, and it counts as the left mouse button for
  [[MouseDown]].
- Read `TouchCount` once per frame, and then read the positions of the touches with `TouchX` and `TouchY`.
- The chapter [[input-devices]] shows the keyboard, mouse, gamepad and touch functions together.

#### Example
```basic
' Report every touch on the screen; a headless run reports none
Dim count As Integer = TouchCount
Print "touches: " & count
Dim i As Integer
For i = 1 To count
    Print "touch " & i & " at " & TouchX(i) & "," & TouchY(i)
Next
Print "touch 1 x without a touch: " & TouchX(1)
```
```output
touches: 0
touch 1 x without a touch: 0
```

#### See also
[[TouchX]] · [[TouchY]] · [[MouseX]] · [[MouseDown]] · [[input-devices]]

## TouchX {#ref-touchx}

{{signatures TouchX}}

Returns the horizontal position of touch *i* in pixels of the graphics screen. Touch 1 is the first touch that started.

#### Parameters
- *i* — the number of the touch, from 1 to [[TouchCount]].

#### Returns
An `Integer`.

#### Errors
None. A number of a touch that does not exist returns 0 rather than an error.

#### Remarks
- The result is 0 when no graphics screen is open, and when *i* is 0, negative or larger than `TouchCount`.
- A position outside the screen is limited to the screen. A position left of the screen reads as 0, and a position right
  of it reads as the last pixel column of the screen. A screen 320 pixels wide has the columns 0 to 319.
- In a headless run there is no touch, so the result is always 0.
- [[TouchY]] gives the vertical position of the same touch.

#### Example
```basic
' Without a touch, and for a touch number that does not exist, the position is 0
Print "x: " & TouchX(1) & ", y: " & TouchY(1)
Print "touch 0 at: " & TouchX(0) & ", " & TouchY(0)
```
```output
x: 0, y: 0
touch 0 at: 0, 0
```

#### See also
[[TouchY]] · [[TouchCount]] · [[Screen]] · [[input-devices]]

## TouchY {#ref-touchy}

{{signatures TouchY}}

Returns the vertical position of touch *i* in pixels of the graphics screen. The number *i* counts the touches in the
order in which they started, exactly as for [[TouchX]].

#### Parameters
- *i* — the number of the touch, from 1 to [[TouchCount]].

#### Returns
An `Integer`.

#### Errors
None. A number of a touch that does not exist returns 0.

#### Remarks
- The result is 0 when no graphics screen is open, and when *i* does not number an existing touch.
- The value is limited to the screen. A position above the screen reads as 0, and one below it reads as the last pixel
  row of the screen. A screen 180 pixels high has the rows 0 to 179.
- Read `TouchX` and `TouchY` for the same *i* in the same frame, so that both values belong to the same touch.

#### Example
```basic
' Make a point from the first touch, which reads 0, 0 in a headless run
Dim px As Integer = TouchX(1)
Dim py As Integer = TouchY(1)
Print "the first touch is at (" & px & ", " & py & ")"
```
```output
the first touch is at (0, 0)
```

#### See also
[[TouchX]] · [[TouchCount]] · [[input-devices]]

## Triangle {#ref-triangle}

{{signatures Triangle}}

Draws a triangle with the corners (*x1*, *y1*), (*x2*, *y2*) and (*x3*, *y3*). The triangle is filled with the colour, or
drawn as an outline when *filled* is `False`.

#### Parameters
- *x1*, *y1* — the first corner, as `Double` values in pixels.
- *x2*, *y2* — the second corner.
- *x3*, *y3* — the third corner.
- *color* — the colour, as an `Integer` such as `RGB(255, 200, 0)`.
- *filled* — a `Boolean`. `True` fills the triangle and is the default. `False` draws only its outline.

#### Errors
None. A corner with a coordinate that is not a finite number is skipped, and the triangle is not drawn.

#### Remarks
- The three corners may be given in any order. The triangle is the same either way.
- Like the other drawing commands, `Triangle` paints the frame that nobody sees yet. The triangle is shown by the next
  [[Flip]].
- When a [[Camera]] is on, the corners are world coordinates, as for every other drawing command.
- [[SetAlpha]] and [[SetBlend]] change a triangle in the same way as every other later drawing.
- The chapter [[drawing-commands]] lists the drawing commands together.

#### Example
```basic graphics title="A filled and an outlined triangle"
Screen 320, 180
Cls RGB(16, 24, 48)
Triangle 160, 20, 60, 160, 260, 160, RGB(255, 200, 0)
Triangle 160, 60, 110, 130, 210, 130, RGB(200, 60, 40), False
Flip
```

The picture shows a large yellow triangle with a smaller red outline inside its top part.

#### See also
[[Rect]] · [[Circle]] · [[Line]] · [[Flip]] · [[drawing-commands]]

## Trim {#ref-trim}

{{signatures Trim}}

Returns *s* without its leading and its trailing spaces. Spaces inside the text stay.

#### Parameters
- *s* — the string to trim.

#### Returns
A `String`. The result is a new string, and *s* keeps its value.

#### Errors
None.

#### Remarks
- Only the space character, with code 32, is removed. A tab, a line feed or any other character stays.
- `Trim("  a b  ")` gives `"a b"`. The space between the letters stays.
- A string that holds only spaces gives the empty string.
- `Trim$` is an alias of `Trim`, with the same result.
- To remove one side only, use [[LTrim]] for the leading spaces and [[RTrim]] for the trailing spaces.

#### Example
```basic
' Trim removes the spaces at both ends; LTrim and RTrim remove one side
Dim padded As String = "   Ada Lovelace   "
Print "[" & Trim(padded) & "]"
Print "[" & LTrim(padded) & "]"
Print "[" & RTrim(padded) & "]"
Print "[" & Trim("   ") & "]"
Print "[" & Trim$(" q ") & LTrim$(" r") & RTrim$("s ") & "]"
```
```output
[Ada Lovelace]
[Ada Lovelace   ]
[   Ada Lovelace]
[]
[qrs]
```

#### See also
[[LTrim]] · [[RTrim]] · [[Len]] · [[strings]]

## True {#ref-true}

*Keyword*

```syntax
True
```

The `Boolean` value for "yes". A comparison that holds gives `True`, and `Not False` gives `True`.

#### Remarks
- As a number, `True` is -1. `CInt(True)` is -1.
- `Print` and the `&` operator write `True` as the word True, without a leading space.
- The operators `And`, `Or`, `Xor`, `Eqv` and `Imp` work on two `Boolean` values and give a `Boolean`.
- Compare [[False]], the value for "no".

> [!QBASIC]
> QBasic has no `Boolean` type and no `True` keyword; its programs often declare `CONST TRUE = -1`. WasBas keeps the
> QBasic numbers: converted to a number, `True` is -1.

#### Example
```basic
' True is -1 as a number; Xor gives True when exactly one side is True
Dim ready As Boolean = True
Print "ready is " & ready
Print "as a number: " & CInt(ready)
Print "True And False is " & (True And False)
Print "True Xor True is " & (True Xor True)
```
```output
ready is True
as a number: -1
True And False is False
True Xor True is False
```

#### See also
[[False]] · [[Boolean]] · [[Not]] · [[Xor]] · [[CInt]]

## Try … Catch … Finally … End Try {#ref-try}

*Statement*

```syntax
Try
    *statements*
[Catch [*name*] [As *type*] [When *condition*]
    *catch statements*]...
[Finally
    *final statements*]
End Try
```

Runs *statements*. When one of them fails or throws an exception, the first `Catch` clause whose type matches, and whose
`When` condition is true, handles the error. The `Finally` clause runs on every way out of the block.

#### Parameters
- *statements* — the code that may fail.
- *name* — the variable that holds the exception inside the clause. It is a new local variable of the clause, so two
  clauses may both name it `e`.
- *type* — the class of the exceptions that the clause handles. It is `Exception` or a class derived from it. Without
  `As`, a clause handles every exception.
- *condition* — a `When` filter. The clause runs only when the condition is true. Otherwise the next clause is tried.
- *catch statements* — the code that handles the error.
- *final statements* — the code that runs in every case. See [[Finally]].

#### Errors
- Compile error [[WB1013]] when the block has neither a `Catch` nor a `Finally` clause ("'Try' is missing its 'Catch or
  Finally'").
- Compile error [[WB1031]] when a `Catch` clause follows the `Finally` clause.
- Compile error [[WB2401]] when a `Catch` clause names a type that is not `Exception` or a class derived from it.
- Compile error [[WB2403]] when a `GoTo` jumps into or out of a `Try`, `Catch` or `Finally` part.
- Compile error [[WB2404]] when a `Finally` clause contains a `Return`, or an `Exit` or `Continue` that leaves it.

#### Remarks
- Runtime errors and thrown exceptions both reach the `Catch` clauses. A runtime error arrives as a [[RuntimeError]]
  object with its `Number` and `Message`. For example, a division with `\` by zero is runtime error [[rt11]], and a
  subscript outside an array is runtime error [[rt9]].
- After a `Catch` clause has run, `Err.Number` holds the number of the caught error, and `Err.Description` holds its
  message. For an exception that is not a `RuntimeError`, `Err.Number` is 1000. Both are 0 and the empty string before
  any `Catch` has run. They keep their values after the `Try` block ends.
- `Exit Try` in *statements* or in a `Catch` clause jumps to the `Finally` clause.
- The `Finally` clause runs when a clause handles an error, when no clause does, and when `Exit`, `Continue` or `Return`
  leaves the block early.
- When no clause handles an error, the `Finally` clause runs first, and then the error goes on to the next `Try` block
  outside. An error that nothing catches ends the program.
- `End`, `Stop`, the limits of a run, stack overflow ([[rt28]]) and out of memory ([[rt7]]) cannot be caught.
- A `Try` block may stand inside another. A clause that does not match passes the exception outward.
- A `Try` may have a `Finally` clause and no `Catch` clause. The error then continues outward after the cleanup.
- The chapter [[exceptions]] explains how to write your own exception classes.

> [!QBASIC]
> QBasic has no `Try` statement. Its errors are handled with `ON ERROR GOTO`. `Try`, `Catch` and `Finally` work as in
> Visual Basic .NET.

#### Example
```basic
' The first Catch whose type matches handles each error
Function Half(n As Integer) As Integer
    If n Mod 2 <> 0 Then Throw New Exception("odd number " & n)
    Return n \ 2
End Function

Dim values() As Integer = {8, 7, 0}
Dim i As Integer
For i = 0 To UBound(values)
    Try
        Print "half of " & values(i) & " is " & Half(values(i))
        Print "  zero check: " & (10 \ values(i))
    Catch e As RuntimeError
        Print "runtime error " & e.Number & ": " & e.Message
    Catch e As Exception
        Print "exception: " & e.Message
    End Try
Next
```
```output
half of 8 is 4
  zero check: 1
exception: odd number 7
half of 0 is 0
runtime error 11: Division by zero
```

#### See also
[[Catch]] · [[Finally]] · [[Throw]] · [[Exception]] · [[RuntimeError]] · [[exceptions]] · [[errors]]

## TryCast {#ref-trycast}

*Function*

```syntax
TryCast(*value*, *type*)
```

Converts *value* to the class or interface *type*, when *value* is an instance of it. When the conversion does not apply,
the result is `Nothing` and no error is raised.

#### Parameters
- *value* — an object, such as a variable of a class type. `Nothing` is also allowed.
- *type* — the class or interface to convert to.

#### Returns
A reference of type *type*, or `Nothing` when *value* is not an instance of *type*. `Nothing` stays `Nothing`.

#### Errors
- Compile error [[WB2132]] when the two types are unrelated classes, so that no object could be both, or when *value* is
  not a class or interface value.
- No runtime error. A mismatch gives `Nothing`.

#### Remarks
- To test the result, compare it with `Nothing`, as `If TryCast(pet, Dog) Is Nothing Then` does.
- [[DirectCast]] does the same conversion, but a mismatch raises runtime error [[rt13]] (Type mismatch) instead.
- [[CType]] is the general conversion. For a class value it works like `DirectCast`.
- [[TypeOf]] answers the question without the conversion, and returns a `Boolean`.
- `TryCast` also converts to an interface. The chapter [[interfaces]] shows the form.

> [!QBASIC]
> QBasic has no classes and no `TryCast`. Visual Basic .NET has the same operator, and it works in the same way.

#### Example
```basic
' TryCast gives a Dog reference, or Nothing when the object is not a Dog
Class Animal
End Class
Class Dog
    Inherits Animal
End Class

Dim pet As Animal = New Dog()
Dim asDog As Dog = TryCast(pet, Dog)
Print "as Dog: " & (asDog Is Nothing)

Dim other As Animal = New Animal()
Dim asDog2 As Dog = TryCast(other, Dog)
Print "other as Dog is Nothing: " & (asDog2 Is Nothing)
```
```output
as Dog: False
other as Dog is Nothing: True
```

#### See also
[[DirectCast]] · [[CType]] · [[TypeOf]] · [[classes]] · [[interfaces]]

## Type … End Type {#ref-type}

*Statement*

```syntax
[Public] Type *name*
    *field* [(*bounds*)] As *type*
    ...
    *member*
    ...
End Type
```

Declares a record type: a value that groups named fields. A `Type` can also hold methods, a constructor `Sub New`,
properties, operators and constants. A variable of a `Type` holds the whole value, and assigning one variable to another
copies every field.

#### Parameters
- *name* — the name of the type. Use it in `Dim` like any other type name.
- *field* — the name of a field, followed by `As` and its type. A field can have a basic type, another `Type`, or a fixed
  array, written with bounds such as `values(1 To 3) As Integer`.
- *member* — a `Sub New`, `Sub`, `Function`, `Property`, `Operator` or `Const`. The chapters [[user-types]] and
  [[enums-operators]] show them.

#### Errors
- Compile error [[WB1019]] when the `Type` stands inside a `Sub` or `Function`.
- Compile error [[WB1029]] when a field has no `As` clause.
- Compile error [[WB1010]] when a field is a dynamic array, written with `()`. A field needs fixed bounds.
- Compile error [[WB1031]] when the `Type` has an `Inherits` clause. Only a `Class` can inherit.

#### Remarks
- `Dim p As Point` creates a record. It needs no `New`. Each field starts with the default value of its type.
- Assigning one record variable to another copies every field, including nested records and array fields. The two
  variables then stay independent.
- A record passed `ByVal` to a procedure is a copy. A record passed `ByRef` lets the procedure change the caller's
  variable.
- A method changes the variable it is called on. A constructor is called with `T(args)`, which builds a new value.
- `Public` in front of `Type` makes the type visible to the other modules of a program, as the prelude does for
  [[Vec2]] and [[Vec3]].
- A `Class` is a reference type: two variables may hold the same object. Two `Type` variables never share their values.
  The chapter [[classes]] describes classes.

> [!QBASIC]
> QBasic has `TYPE … END TYPE` records with fields. A WasBas `Type` is the same idea and can also hold methods and
> operators. Visual Basic .NET calls the same idea a `Structure`.

#### Example
```basic
' A Type groups fields into one value; copying a Type copies every field
Type Cell
    row As Integer
    column As Integer
    label As String
End Type

Dim first As Cell
first.row = 2
first.column = 5
first.label = "start"

Dim second As Cell
second = first
second.label = "goal"

Print first.label & " at " & first.row & "," & first.column
Print second.label & " at " & second.row & "," & second.column
```
```output
start at 2,5
goal at 2,5
```

#### See also
[[user-types]] · [[Class]] · [[Dim]] · [[Operator]] · [[Vec2]] · [[types]]

## TypeOf … Is {#ref-typeof}

*Operator*

```syntax
TypeOf *value* Is *type*
TypeOf *value* IsNot *type*
```

Tests whether *value* is an instance of the class or interface *type*. The result is a `Boolean`. `TypeOf` looks at the
class of the object, not at the type that the variable was declared with. It also finds instances of the classes that
inherit from *type*, and of the classes that implement it when *type* is an interface.

#### Parameters
- *value* — an object reference, or `Nothing`.
- *type* — the name of a class or interface.

#### Returns
A `Boolean`: `True` when *value* is an instance of *type*, otherwise `False`. With `IsNot` the result is the opposite.
`Nothing` is of no type, so `TypeOf` gives `False` for it, and `TypeOf … IsNot` gives `True`.

#### Errors
- Compile error [[WB2131]] when *value* is not a class, an interface or `Nothing`.
- Compile error [[WB2202]] when *type* is not a class or an interface.
- Compile error [[WB1010]] when neither `Is` nor `IsNot` follows *value*.

#### Remarks
- `TypeOf` is an expression, so it works in an `If` condition, as in `If TypeOf item Is Car Then`. Put parentheses
  around it when you print it, as in `(TypeOf item Is Car)`.
- In a larger condition `TypeOf` binds tighter than `AndAlso`, so `TypeOf a Is Car AndAlso ready` tests the class first
  and then the `Boolean`.
- [[TryCast]] also tests the class, and gives back the object converted to the class when the test succeeds.
- [[Is]] compares two references. `TypeOf` compares the class of a reference.
- The chapter [[interfaces]] uses `TypeOf` with interfaces.

> [!QBASIC]
> QBasic has no classes, so it has no `TypeOf`. Visual Basic .NET has `TypeOf … Is` with the same meaning.

#### Example
```basic
' TypeOf tests the class of an object, including the classes it inherits from
Class Vehicle
End Class
Class Car
    Inherits Vehicle
End Class

Dim v As Vehicle = New Car()
Print "is a Car: " & (TypeOf v Is Car)
Print "is a Vehicle: " & (TypeOf v Is Vehicle)
Print "not a Car: " & (TypeOf v IsNot Car)

Dim spare As Vehicle
Print "Nothing is a Car: " & (TypeOf spare Is Car)
```
```output
is a Car: True
is a Vehicle: True
not a Car: False
Nothing is a Car: False
```

#### See also
[[TryCast]] · [[Is]] · [[Nothing]] · [[classes]] · [[interfaces]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference t, TAB to TypeOf" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-20: Reference U, UBound to Until

**Files:**
- Create: `documentation/wasbas-manual/en/ref/u.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference U**

File: `documentation/wasbas-manual/en/ref/u.md`
`````markdown
---
id: reference-u
title: UBound to Until
summary: The builtins and keyword from UBound to Until, with their forms, rules and examples.
---

This part of the reference covers every builtin and keyword whose name starts with U: the array function `UBound`, the
string function `UCase`, and the `Until` keyword of the `Do` loop. Each entry gives the form, the rules and an example.

## UBound {#ref-ubound}

{{signatures UBound}}

Returns the highest index of one dimension of the array *a*. An array of one dimension has one bound. An array of
two or more dimensions has one bound for each dimension, and *dimension* chooses which one to read.

#### Parameters
- *a()* — the array, written with its empty parentheses. It can have any number of dimensions.
- *dimension* — the dimension to read, where 1 is the first. The default is 1.

#### Returns
An `Integer`.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *dimension* is less than 1 or greater than the number of dimensions
  of *a*.

#### Remarks
- A dynamic array that has not been allocated has the upper bound -1. That is why `UBound` of a new `Dim names() As String`
  is -1, until a `ReDim` gives the array its size.
- `Dim a(4) As Integer` has the indexes 0 to 4, so `UBound(a)` is 4. With a bound such as `Dim b(1 To 3)`, the lower
  bound is 1 and `UBound(b)` is 3.
- [[LBound]] returns the lower bound of the same dimension.
- The number of elements of a one-dimensional array is `UBound(a) - LBound(a) + 1`.
- The usual loop over every element runs from `LBound(a)` to `UBound(a)`, so that it works with any bounds. The chapter
  [[arrays]] describes arrays and their bounds.

#### Example
```basic
' UBound and LBound of a two-dimensional array, and of an array that is not sized yet
Dim grid(1 To 3, 0 To 4) As Integer
Print "rows: " & LBound(grid) & " to " & UBound(grid)
Print "columns: " & LBound(grid, 2) & " to " & UBound(grid, 2)

Dim names() As String
Print "empty: " & UBound(names)
ReDim names(1 To 5)
Print "after ReDim: " & UBound(names)
```
```output
rows: 1 to 3
columns: 0 to 4
empty: -1
after ReDim: 5
```

```basic runtime-error=9
' A one-dimensional array has no second dimension, so the second UBound stops the program
Dim a(4) As Integer
Dim d As Integer = 2
Print "first: " & UBound(a)
Print "second: " & UBound(a, d)
```
```output
first: 4
```

#### See also
[[LBound]] · [[ReDim]] · [[Dim]] · [[arrays]]

## UCase {#ref-ucase}

{{signatures UCase}}

Returns *s* with its letters changed to capitals. The letters that change are the ASCII letters and the Latin-1 letters,
such as the letter ü, which becomes Ü.

#### Parameters
- *s* — the string to convert.

#### Returns
A `String`. The result is a new string, and *s* keeps its value.

#### Errors
None.

#### Remarks
- `UCase$` is an alias of `UCase`, with the same result.
- Characters that are not letters, such as digits, spaces and punctuation, stay as they are.
- Letters outside the ASCII and Latin-1 ranges, such as Greek or Cyrillic letters, stay unchanged.
- [[LCase]] is the opposite function. It changes the letters to small letters.
- String comparison is case-sensitive, so `"Yes" = "yes"` is `False`. To compare two strings without regard to their case,
  change both with `UCase` first.

#### Example
```basic
' UCase makes letters capital; compare text with UCase on both sides
Dim word As String = "WasBas"
Print UCase(word)
Print UCase$("hello, world 2")
Print "Yes = yes: " & ("Yes" = "yes")
Print "same after UCase: " & (UCase("yes") = UCase("Yes"))
Print "müde becomes " & UCase("müde")
```
```output
WASBAS
HELLO, WORLD 2
Yes = yes: False
same after UCase: True
müde becomes MÜDE
```

#### See also
[[LCase]] · [[Len]] · [[Trim]] · [[strings]]

## Until {#ref-until}

*Keyword*

```syntax
Do Until *condition*
    *statements*
Loop

Do
    *statements*
Loop Until *condition*
```

A secondary keyword of [[Do]]. It stands after `Do` or after `Loop`, and it says that the loop repeats until the
*condition* becomes true. A `Do Until` loop therefore runs while the condition is still false.

#### Remarks
- With `Until` after `Do`, the condition is tested before each pass, and the body may run zero times.
- With `Until` after `Loop`, the condition is tested after each pass, and the body runs at least once.
- A loop has one condition. Writing a condition after both `Do` and `Loop` is compile error [[WB1016]].
- `Do Until` is the same loop as `Do While Not`. Choose the form that reads more naturally, as the chapter [[loops]]
  explains.
- `While` and `Until` are the two words of the `Do` loop. `Until` is not used with `While … Wend`.

#### Example
```basic
' Do Until repeats while the condition is still false
Dim tries As Integer
Do Until tries = 3
    tries += 1
    Print "try " & tries
Loop
Print "stopped after " & tries & " tries"
```
```output
try 1
try 2
try 3
stopped after 3 tries
```

#### See also
[[Do]] · [[Loop]] · [[While]] · [[loops]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t", "ref/u"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference u, UBound to Until" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-21: Reference V, Val to Vec3

**Files:**
- Create: `documentation/wasbas-manual/en/ref/v.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference V**

File: `documentation/wasbas-manual/en/ref/v.md`
`````markdown
---
id: reference-v
title: Val to Vec3
summary: The builtin Val and the prelude types Vec2 and Vec3, with their members, operators and examples.
---

This part of the reference covers the string function `Val` and the two vector types of the prelude, `Vec2` and `Vec3`.
The vector types are available in every program without an import. Each member and each operator is described with an
example.

## Val {#ref-val}

{{signatures Val}}

Reads the number at the start of *s* and returns it as a `Double`. Reading stops at the first character that cannot
belong to the number. When *s* does not start with a number, the result is 0.

#### Parameters
- *s* — the text to read.

#### Returns
A `Double`.

#### Errors
None. `Val` never raises an error. A number that is too large for a `Double` reads as `Inf`.

#### Remarks
- Leading spaces are skipped, so `Val("  12")` is 12.
- A number may start with a sign, `+` or `-`. It may have a decimal point, and a bare point such as `12.` reads as 12.
- An exponent follows the digits, with the letter `E` or `D`, and an optional sign: `Val("2E-2")` is 0.02 and
  `Val("1.5D3")` is 1500.
- The prefixes `&H` for hexadecimal, `&O` for octal and `&B` for binary are read as well, in either letter case. So
  `Val("&HFF")` and `Val("&hff")` are both 255, and `Val("&B101")` is 5.
- A prefixed number is not limited to 32 bits. `Val("&HFFFFFFFF")` is 4294967295.
- Reading stops at the first invalid character. `Val("&H1G")` is 1 and `Val("3.25xyz")` is 3.25.
- `Val("&")` is 0, because a prefix with no digits is not a number.
- `Val` reads only the number at the start, and does not check the rest. For text that holds only a whole number, `CInt`
  turns the result into an `Integer`.
- [[Str]] is the reverse function. It writes a number as text.

#### Example
```basic
' Val reads the number at the start of a string and gives 0 when there is none
Print "42 + 1 = " & (Val("42") + 1)
Print "3.5 meters reads as " & Val("3.5 meters")
Print "abc reads as " & Val("abc")
Print "&HFF reads as " & Val("&HFF")
Print "2E-2 reads as " & Val("2E-2")
```
```output
42 + 1 = 43
3.5 meters reads as 3.5
abc reads as 0
&HFF reads as 255
2E-2 reads as 0.02
```

#### See also
[[Str]] · [[CInt]] · [[Chr]] · [[Asc]] · [[strings]]

## Vec2 {#cls-vec2}

*Type*

```syntax
Vec2(*x*, *y*)
```

A two-dimensional vector: a value with an `X` part and a `Y` part. Vectors hold positions, speeds and directions in a
game. `Vec2` is a public type of the prelude, so a program uses it without an import. It is a `TYPE`, as described in
the chapter [[user-types]], so a `Vec2` is a value: assigning one to another copies both parts.

A variable declared without a value holds (0, 0). Create a vector with its constructor, as in `Vec2(3, 4)`. Both parts
are `Double` values, and an `Integer` argument is converted to `Double`.

The operators of `Vec2` are:
- `a + b` and `a - b` add and subtract two vectors part by part.
- `-a` gives the vector with both parts negated.
- `a * s` and `s * a` multiply both parts by the number *s*.
- `a / s` divides both parts by the number *s*. Dividing by 0 gives `Inf` and raises no error.
- `a = b` is `True` when both parts are equal, and `a <> b` is `True` when at least one part differs.
- `a += b`, `a -= b`, `a *= s` and `a /= s` update the variable in place.

#### Remarks
- Two vectors cannot be multiplied with `*`. The product of two vectors is not defined, and the compiler reports
  [[WB2102]]. Use [[Vec2.Dot]] for the dot product instead.
- The `=` operator decides the comparison in the lists of the library. [[List.Contains]], [[List.IndexOf]] and
  [[List.Remove]] find a `Vec2` by its value.
- The members [[Vec2.Length]], [[Vec2.Normalized]] and [[Vec2.Dot]] are methods. Call them with parentheses after the
  name, as in `a.Length()`. The parts are read and written as fields, as in `a.X`.
- The chapter [[enums-operators]] describes how a program defines operators for its own types.

> [!WARNING]
> Names are not case-sensitive. A parameter named `x` in a `Sub New` would hide the field `X`, so an assignment to `X`
> would set the parameter. Give parameters of your own constructors other names, such as `px` and `py`, and set the
> fields with `Me.X = px`.

#### Example
```basic
' Two vectors: add them, scale them, and measure them
Dim a As Vec2 = Vec2(3, 4)
Dim b As Vec2 = Vec2(1, -2)
Dim total As Vec2 = a + b
Dim scaled As Vec2 = a * 2
Print "sum: " & total.X & ", " & total.Y
Print "twice a: " & scaled.X & ", " & scaled.Y
Print "length of a: " & a.Length()
Print "a dot b: " & a.Dot(b)
```
```output
sum: 4, 2
twice a: 6, 8
length of a: 5
a dot b: -5
```

#### See also
[[Vec3]] · [[List]] · [[operators]] · [[user-types]] · [[enums-operators]] · [[collections]]

### Vec2.New {#cls-vec2-new}

```syntax
Vec2(*x*, *y*)
```

The constructor. It creates a vector with the part `X` equal to *x* and the part `Y` equal to *y*.

#### Parameters
- *x* — the `X` part, a `Double`.
- *y* — the `Y` part, a `Double`.

#### Returns
The new `Vec2`.

#### Errors
None.

#### Remarks
- Write the constructor as `Vec2(3, 4)`. The result can be assigned, passed to a procedure, or added to a list.
- Every argument is converted to `Double`, so `Vec2(3, 4)` and `Vec2(3.0, 4.0)` are the same vector.

#### Example
```basic
' The constructor takes the X part and the Y part
Dim p As Vec2 = Vec2(1.5, -2)
Print "p: " & p.X & ", " & p.Y
Dim origin As Vec2 = Vec2(0, 0)
Print "origin length: " & origin.Length()
```
```output
p: 1.5, -2
origin length: 0
```

#### See also
[[Vec2]] · [[Vec2.X]] · [[Vec2.Y]]

### Vec2.Dot {#cls-vec2-dot}

```syntax
*a*.Dot(*b*)
```

Returns the dot product of the vectors *a* and *b*: the product of their `X` parts plus the product of their `Y` parts.

#### Parameters
- *b* — the other `Vec2`.

#### Returns
A `Double`. Two vectors at a right angle have the dot product 0. A vector's dot product with itself is the square of its
length.

#### Errors
None.

#### Remarks
- The result is a number, not a vector. Use it to measure how much two directions agree.
- `a.Dot(a)` gives the square of [[Vec2.Length]], without the square root.

#### Example
```basic
' Perpendicular vectors have a dot product of 0; a vector dotted with itself is its squared length
Dim east As Vec2 = Vec2(1, 0)
Dim north As Vec2 = Vec2(0, 1)
Print "east dot north: " & east.Dot(north)
Dim a As Vec2 = Vec2(3, 4)
Print "a dot a: " & a.Dot(a)
```
```output
east dot north: 0
a dot a: 25
```

#### See also
[[Vec2]] · [[Vec3.Dot]] · [[Vec2.Length]]

### Vec2.Length {#cls-vec2-length}

```syntax
*a*.Length()
```

Returns the length of the vector: the square root of the sum of the squares of its parts.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- A vector of length 0 has the length 0.
- To get a vector of length 1 with the same direction, use [[Vec2.Normalized]].

#### Example
```basic
' The length of (3, 4) is 5, and the zero vector has no length
Dim a As Vec2 = Vec2(3, 4)
Print "length of a: " & a.Length()
Dim zero As Vec2
Print "length of zero: " & zero.Length()
```
```output
length of a: 5
length of zero: 0
```

#### See also
[[Vec2]] · [[Vec2.Dot]] · [[Vec2.Normalized]] · [[Sqr]]

### Vec2.Normalized {#cls-vec2-normalized}

```syntax
*a*.Normalized()
```

Returns a vector that points in the same direction as *a* and has the length 1.

#### Returns
A `Vec2`. The zero vector has no direction, so `Normalized` returns the zero vector (0, 0) for it.

#### Errors
None.

#### Remarks
- *a* itself does not change. Assign the result to a variable to keep it.
- Normalizing a vector that is already of length 1 gives the same vector again.

#### Example
```basic
' Normalized keeps the direction and sets the length to 1
Dim up As Vec2 = Vec2(0, 5)
Dim unit As Vec2 = up.Normalized()
Print "unit: " & unit.X & ", " & unit.Y
Dim still As Vec2
Dim same As Vec2 = still.Normalized()
Print "zero stays zero: " & same.Length()
```
```output
unit: 0, 1
zero stays zero: 0
```

#### See also
[[Vec2]] · [[Vec2.Length]] · [[Vec3.Normalized]]

### Vec2.X {#cls-vec2-x}

```syntax
*a*.X
```

The horizontal part of the vector, a `Double`. It is a field, so a program reads it and writes it like a variable.

#### Remarks
- Assigning to `X` changes only the one part. `Y` keeps its value.

#### Example
```basic
' X is a field: a program reads it and writes it
Dim a As Vec2 = Vec2(3, 4)
a.X = 7
Print "a is now " & a.X & ", " & a.Y
```
```output
a is now 7, 4
```

#### See also
[[Vec2]] · [[Vec2.Y]] · [[Vec2.New]]

### Vec2.Y {#cls-vec2-y}

```syntax
*a*.Y
```

The vertical part of the vector, a `Double`. Like `X`, it is a field that can be read and written.

#### Remarks
- Assigning to `Y` changes only the one part. `X` keeps its value.

#### Example
```basic
' Y is a field too; the vector's X part and Y part are read separately
Dim velocity As Vec2 = Vec2(2, -1)
velocity.Y = velocity.Y - 9
Print "velocity: " & velocity.X & ", " & velocity.Y
```
```output
velocity: 2, -10
```

#### See also
[[Vec2]] · [[Vec2.X]] · [[Vec2.New]]

## Vec3 {#cls-vec3}

*Type*

```syntax
Vec3(*x*, *y*, *z*)
```

A three-dimensional vector: a value with an `X` part, a `Y` part and a `Z` part. It works like [[Vec2]] and holds
positions and directions in three dimensions. `Vec3` is a public type of the prelude, and a program uses it without an
import. It is a `TYPE`, so assigning one vector to another copies all three parts.

A variable declared without a value holds (0, 0, 0). Create a vector with its constructor, as in `Vec3(1, 2, 3)`.

The operators of `Vec3` are:
- `a + b` and `a - b` add and subtract two vectors part by part.
- `-a` gives the vector with all three parts negated.
- `a * s` and `s * a` multiply all parts by the number *s*.
- `a / s` divides all parts by the number *s*. Dividing by 0 gives `Inf` and raises no error.
- `a = b` is `True` when all three parts are equal, and `a <> b` is `True` when at least one part differs.
- `a += b`, `a -= b`, `a *= s` and `a /= s` update the variable in place.

#### Remarks
- The product of two vectors is not defined with `*`, and the compiler reports [[WB2102]]. Use [[Vec3.Dot]] for the dot
  product and [[Vec3.Cross]] for the cross product.
- The `=` operator decides the comparison in the lists of the library, as for [[Vec2]]. [[List.Contains]] and
  [[List.IndexOf]] find a `Vec3` by its value.
- The members are methods and fields: [[Vec3.Cross]], [[Vec3.Dot]], [[Vec3.Length]] and [[Vec3.Normalized]] are methods
  that take parentheses, and `X`, `Y` and `Z` are fields.
- The chapter [[enums-operators]] shows how a program defines operators for its own types.

#### Example
```basic
' Two vectors in three dimensions: cross product, dot product and scaled sum
Dim i3 As Vec3 = Vec3(1, 2, 3)
Dim j3 As Vec3 = Vec3(4, 5, 6)
Dim k3 As Vec3 = i3.Cross(j3)
Print "cross: " & k3.X & ", " & k3.Y & ", " & k3.Z
Print "dot: " & i3.Dot(j3)
Dim sum As Vec3 = (i3 + j3) * 2
Print "sum doubled: " & sum.X & ", " & sum.Y & ", " & sum.Z
```
```output
cross: -3, 6, -3
dot: 32
sum doubled: 10, 14, 18
```

#### See also
[[Vec2]] · [[List]] · [[operators]] · [[user-types]] · [[enums-operators]] · [[collections]]

### Vec3.New {#cls-vec3-new}

```syntax
Vec3(*x*, *y*, *z*)
```

The constructor. It creates a vector with the parts `X`, `Y` and `Z` set to *x*, *y* and *z*.

#### Parameters
- *x* — the `X` part, a `Double`.
- *y* — the `Y` part, a `Double`.
- *z* — the `Z` part, a `Double`.

#### Returns
The new `Vec3`.

#### Errors
None.

#### Remarks
- Every argument is converted to `Double`, so an `Integer` argument gives the same vector as the decimal number.
- Give the parameters of your own constructors names that differ from the field names, as the warning in [[Vec2]]
  explains.

#### Example
```basic
' The constructor sets the three parts in order
Dim gravity As Vec3 = Vec3(0, -9.5, 0)
Print "gravity: " & gravity.X & ", " & gravity.Y & ", " & gravity.Z
```
```output
gravity: 0, -9.5, 0
```

#### See also
[[Vec3]] · [[Vec3.X]] · [[Vec2.New]]

### Vec3.Cross {#cls-vec3-cross}

```syntax
*a*.Cross(*b*)
```

Returns the cross product of *a* and *b*: a vector that is at a right angle to both of them.

#### Parameters
- *b* — the other `Vec3`.

#### Returns
A `Vec3`. Its parts are *a*.Y × *b*.Z − *a*.Z × *b*.Y, *a*.Z × *b*.X − *a*.X × *b*.Z and *a*.X × *b*.Y − *a*.Y × *b*.X.

#### Errors
None.

#### Remarks
- The result is at a right angle to both *a* and *b*. The cross product of two parallel vectors, or of a vector with
  itself, is the zero vector.
- Swapping the operands changes the sign of the result: `b.Cross(a)` is the negative of `a.Cross(b)`.
- The length of the cross product is the area of the parallelogram that *a* and *b* span.

#### Example
```basic
' The cross product of the X axis and the Y axis is the Z axis
Dim xAxis As Vec3 = Vec3(1, 0, 0)
Dim yAxis As Vec3 = Vec3(0, 1, 0)
Dim zAxis As Vec3 = xAxis.Cross(yAxis)
Print "x cross y: " & zAxis.X & ", " & zAxis.Y & ", " & zAxis.Z
Print "y cross x: " & yAxis.Cross(xAxis).Z
```
```output
x cross y: 0, 0, 1
y cross x: -1
```

#### See also
[[Vec3]] · [[Vec3.Dot]] · [[Vec3.Length]]

### Vec3.Dot {#cls-vec3-dot}

```syntax
*a*.Dot(*b*)
```

Returns the dot product of the vectors *a* and *b*: the sum of the products of their `X`, `Y` and `Z` parts.

#### Parameters
- *b* — the other `Vec3`.

#### Returns
A `Double`. Two vectors at a right angle have the dot product 0. A vector's dot product with itself is the square of its
length.

#### Errors
None.

#### Remarks
- `a.Dot(a)` gives the square of [[Vec3.Length]], without the square root.
- The result is a number. Use it to measure how far two directions agree.

#### Example
```basic
' The dot product of a vector with itself is its squared length
Dim w As Vec3 = Vec3(2, 3, 6)
Print "w dot w: " & w.Dot(w)
Print "length of w: " & w.Length()
```
```output
w dot w: 49
length of w: 7
```

#### See also
[[Vec3]] · [[Vec2.Dot]] · [[Vec3.Cross]] · [[Vec3.Length]]

### Vec3.Length {#cls-vec3-length}

```syntax
*a*.Length()
```

Returns the length of the vector: the square root of the sum of the squares of its three parts.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- A vector of length 0 has the length 0.
- [[Vec3.Normalized]] gives a vector of length 1 with the same direction.

#### Example
```basic
' The length of (2, 3, 6) is 7, because 2 × 2 + 3 × 3 + 6 × 6 is 49
Dim w As Vec3 = Vec3(2, 3, 6)
Print "length: " & w.Length()
```
```output
length: 7
```

#### See also
[[Vec3]] · [[Vec3.Dot]] · [[Vec3.Normalized]] · [[Sqr]]

### Vec3.Normalized {#cls-vec3-normalized}

```syntax
*a*.Normalized()
```

Returns a vector that points in the same direction as *a* and has the length 1.

#### Returns
A `Vec3`. The zero vector has no direction, so `Normalized` returns the zero vector (0, 0, 0) for it.

#### Errors
None.

#### Remarks
- *a* itself does not change. Assign the result to a variable to keep it.
- [[Vec3.Length]] of the result is 1, apart from rounding of the parts.

#### Example
```basic
' Normalized turns (0, 0, 5) into the unit vector on the Z axis
Dim up As Vec3 = Vec3(0, 0, 5)
Dim unit As Vec3 = up.Normalized()
Print "unit: " & unit.X & ", " & unit.Y & ", " & unit.Z
```
```output
unit: 0, 0, 1
```

#### See also
[[Vec3]] · [[Vec3.Length]] · [[Vec2.Normalized]]

### Vec3.X {#cls-vec3-x}

```syntax
*a*.X
```

The first part of the vector, a `Double`. It is a field, so a program reads it and writes it like a variable.

#### Remarks
- Assigning to `X` changes only that part.

#### Example
```basic
' X is a field; changing it leaves Y and Z as they were
Dim a As Vec3 = Vec3(1, 2, 3)
a.X = 10
Print "a is now " & a.X & ", " & a.Y & ", " & a.Z
```
```output
a is now 10, 2, 3
```

#### See also
[[Vec3]] · [[Vec3.Y]] · [[Vec3.Z]]

### Vec3.Y {#cls-vec3-y}

```syntax
*a*.Y
```

The second part of the vector, a `Double`. Like `X` and `Z`, it is a field that can be read and written.

#### Remarks
- Assigning to `Y` changes only that part.

#### Example
```basic
' Y is the second part; reading it does not change the vector
Dim a As Vec3 = Vec3(1, 2, 3)
Print "Y of a: " & a.Y
Print "a unchanged: " & a.X & ", " & a.Y & ", " & a.Z
```
```output
Y of a: 2
a unchanged: 1, 2, 3
```

#### See also
[[Vec3]] · [[Vec3.X]] · [[Vec3.Z]]

### Vec3.Z {#cls-vec3-z}

```syntax
*a*.Z
```

The third part of the vector, a `Double`. It is a field, so a program reads it and writes it like a variable.

#### Remarks
- Assigning to `Z` changes only that part.
- The `Z` part is the height in a three-dimensional game, when `X` and `Y` describe the ground.

#### Example
```basic
' A fall: each step lowers the Z part of a position
Dim position As Vec3 = Vec3(4, 5, 10)
Dim pass As Integer
For pass = 1 To 3
    position.Z = position.Z - 4
Next
Print "height after three steps: " & position.Z
```
```output
height after three steps: -2
```

#### See also
[[Vec3]] · [[Vec3.X]] · [[Vec3.Y]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t", "ref/u"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t", "ref/u", "ref/v"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference v, Val to Vec3" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-22: Reference W, Wend to Width

**Files:**
- Create: `documentation/wasbas-manual/en/ref/w.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference W**

File: `documentation/wasbas-manual/en/ref/w.md`
`````markdown
---
id: reference-w
title: Wend to Width
summary: The While loop, its closing keyword Wend, and the Width statement, with their forms, rules and examples.
---

This part of the reference covers the `While … Wend` loop with its closing keyword `Wend`, and the `Width` statement that
sets the size of the text screen. Each entry gives the form, the rules and an example.

## Wend {#ref-wend}

*Keyword*

```syntax
While *condition*
    *statements*
Wend
```

A secondary keyword of [[While]]. It closes a `While` loop, and the program continues after it. Every `While` needs its
`Wend`, and a `Wend` needs a `While` before it.

#### Remarks
- `Wend` is the only word that closes a `While` loop. WasBas has no `End While`.
- A `While` without its `Wend` is compile error [[WB1013]] ("'While' is missing its 'Wend'").
- A `Wend` without a `While` before it is compile error [[WB1014]] ("'Wend' has no matching 'While'").
- The `Do While … Loop` form in [[Do]] does the same work, and closes with `Loop`.

#### Example
```basic
' Wend closes the loop; the program goes on after it
Dim seconds As Integer = 3
While seconds > 0
    Print seconds & "..."
    seconds -= 1
Wend
Print "go"
```
```output
3...
2...
1...
go
```

#### See also
[[While]] · [[Do]] · [[Exit]] · [[Continue]] · [[loops]]

## While … Wend {#ref-while}

*Statement*

```syntax
While *condition*
    *statements*
Wend
```

Repeats *statements* as long as *condition* is true. The condition is tested before each pass, so the body does not run at
all when the condition is false from the start.

#### Parameters
- *condition* — an expression that gives a `Boolean`, or a number, where 0 is false and any other number is true.
- *statements* — the body of the loop. It runs once for every pass.

#### Errors
- Compile error [[WB1013]] when the `While` has no `Wend`.
- Compile error [[WB1014]] when a `Wend` has no `While`.
- Compile error [[WB1020]] when an `Exit While` stands outside a `While` loop.
- Compile error [[WB1021]] when a `Continue While` stands outside a `While` loop.

#### Remarks
- The loop works like `Do While … Loop`. The test comes before each pass.
- Make sure that the body changes the condition. Otherwise the loop never ends, as the chapter [[loops]] explains.
- `Exit While` leaves the loop at once, and the program continues after the `Wend`.
- `Continue While` skips the rest of the body and tests the condition again.
- Loops may be nested. `Exit While` and `Continue While` act on the innermost `While` loop around them.
- Use `While` when the number of passes is not known before the loop starts. Use [[For]] when it is known.

> [!QBASIC]
> QBasic has the same `WHILE … WEND` loop, and WasBas keeps its spelling. Visual Basic .NET closes the loop with
> `End While` instead of `Wend`.

#### Example
```basic
' Halve a value until the loop has halved it three times; Exit While stops it early
Dim value As Integer = 100
Dim halvings As Integer
While value > 1
    value \= 2
    halvings += 1
    If halvings = 3 Then Exit While
Wend
Print "value " & value & " after " & halvings & " halvings"
```
```output
value 12 after 3 halvings
```

#### See also
[[Wend]] · [[Do]] · [[Exit]] · [[Continue]] · [[For]] · [[loops]]

## Width {#ref-width}

{{signatures Width}}

Sets the size of the text screen to *cols* columns and *rows* rows, and clears the screen. The text screen is the screen
that `Print` and `Input` use. The graphics screen that [[Screen]] opens is not changed.

#### Parameters
- *cols* — the number of columns: 40 or 80.
- *rows* — the number of rows: 25, 43 or 50. The default, -1, keeps the number of rows that the screen has.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *cols* is not 40 or 80, or when *rows* is not -1, 25, 43 or 50. The
size is not changed, and the program stops.

#### Remarks
- `Width` clears the text screen, as [[Cls]] does with no colour.
- A comma in [[Print]] moves to the next print zone, and a zone is 14 columns wide. A comma whose zone would start beyond
  the last column of the screen starts a new line instead. With 40 columns the zones start at columns 0, 14 and 28.

> [!QBASIC]
> QBasic's `WIDTH` also sets the columns and the lines of the text screen, with the same kind of values.

#### Example
```basic
' Width 40 gives a narrower text screen; a comma starts a new line after the third zone
Width 40
Print "a", "b", "c", "d"
Print "ready"
```
```output
a             b             c
d
ready
```

```basic runtime-error=5
' Only 40 and 80 columns exist, so 60 stops the program
Print "before"
Width 60
Print "never printed"
```
```output
before
```

#### See also
[[Cls]] · [[Print]] · [[Locate]] · [[Color]] · [[screen]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t", "ref/u", "ref/v"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t", "ref/u", "ref/v", "ref/w"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference w, Wend to Width" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-23: Reference X, Xor

**Files:**
- Create: `documentation/wasbas-manual/en/ref/x.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `reference` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Reference X**

File: `documentation/wasbas-manual/en/ref/x.md`
`````markdown
---
id: reference-x
title: Xor
summary: The Xor operator, which is True when exactly one of two Boolean values is True, and works bit by bit on whole numbers.
---

This part of the reference covers the one keyword whose name starts with X: the `Xor` operator. Its entry gives the form,
the rules and an example.

## Xor {#ref-xor}

*Operator*

```syntax
*a* Xor *b*
```

The exclusive or of two values. On two `Boolean` values, `Xor` gives `True` when exactly one of them is `True`, and
`False` when both are `True` or both are `False`. On whole numbers it works bit by bit, as the other bitwise operators
do.

#### Parameters
- *a*, *b* — two `Boolean` values, or two whole numbers. A `Boolean` may be mixed with a whole number. The result takes
  the wider of the two integer types.

#### Returns
A `Boolean` when both operands are `Boolean`. Otherwise a whole number of the wider integer type, with the bits of the
two operands combined.

#### Errors
- Compile error [[WB2102]] when an operand is not a `Boolean` and not a whole number, such as a `String`.

#### Remarks
- `Xor` evaluates both operands. Only [[AndAlso]] and [[OrElse]] skip the right operand.
- The operator binds more loosely than the comparisons, so `a > 1 Xor b > 2` compares first and then combines the two
  `Boolean` results. It binds more tightly than [[Eqv]] and [[Imp]].
- A `Boolean` is -1 when it is read as a number, and 0 for `False`. So `True Xor 6` works on the bits of -1 and 6, and the
  result is -7.
- Both conditions of an `Xor` are always evaluated. If the left condition already decides the result, use [[AndAlso]] or
  [[OrElse]] to skip the right one, as those operators do for `And` and `Or`.
- The other bitwise and logical operators, [[And]], [[Or]] and [[Not]], are described in their own entries.

> [!QBASIC]
> QBasic has `XOR` and works bit by bit on whole numbers, as WasBas does. QBasic has no `Boolean` type, so the `True`
> value there is the number -1.

#### Example
```basic
' Xor is True when exactly one side is True; on whole numbers it works bit by bit
Dim a As Boolean = True
Dim b As Boolean = True
Print "True Xor False: " & (True Xor False)
Print "a Xor b: " & (a Xor b)
Print "12 Xor 10: " & (12 Xor 10)
Print "True Xor 6: " & (True Xor 6)
```
```output
True Xor False: True
a Xor b: False
12 Xor 10: 6
True Xor 6: -7
```

The result 6 comes from the bits 1100 and 1010, where each bit is set in exactly one of the two numbers: 0110 is 6.

#### See also
[[And]] · [[Or]] · [[Not]] · [[Eqv]] · [[Imp]] · [[True]] · [[operators]]
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t", "ref/u", "ref/v", "ref/w"]},
```
New:
```json
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/a", "ref/b", "ref/c", "ref/d", "ref/e", "ref/f", "ref/g", "ref/i", "ref/j", "ref/k", "ref/l", "ref/m", "ref/n", "ref/o", "ref/p", "ref/q", "ref/r", "ref/s", "ref/t", "ref/u", "ref/v", "ref/w", "ref/x"]},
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): reference x, Xor" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-24: Appendix A, Compile errors

**Files:**
- Modify (full rewrite): `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write the new version of Appendix A**

File: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
`````markdown
---
id: compile-errors
title: Compile errors
summary: Every WB diagnostic with its message, a program that causes it, and the fix.
---

Before a program runs, WasBas checks all of it. Each problem the check finds is a *diagnostic*. This appendix lists
every diagnostic by its code. Each entry explains the cause, shows a short program that triggers the diagnostic, and
shows the corrected program. A few codes cannot come from an ordinary program, such as the internal errors; their
entries say when they appear.

## Reading a diagnostic

A diagnostic has a position, a severity, a code and a message. The WasBas IDE shows diagnostics in its problems list.
In text form, the error from the `Exit For` example in [[loops|Chapter 7]] reads:

```text
main.bas:5:19: error WB1020: 'Exit For' is not inside a For block
```

From left to right:

- `main.bas` is the file, and `5:19` the line and the column where the problem starts. Lines and columns count
  from 1.
- `error` is the severity.
- `WB1020` is the code. A code never changes from one version of WasBas to the next, so it always leads to the same
  entry in this appendix.
- The rest is the message, with names from your program filled in. Each entry below shows the message as a template,
  in which a word in braces, such as `{kind}`, stands for the part that is filled in.

In the IDE, the ? button next to a problem opens its entry here. The editor marks the same place in the text, as
[[ide]] describes. The checker reports every problem it finds, and the problems list keeps them in the order of their
position in the file. One mistake can cause several later problems, so fix the first one in the list and check again.

## Severities

Every code has a fixed severity:

- **Error.** The program cannot run until you fix the problem. Most codes are errors.
- **Warning.** The program compiles and runs, but part of it probably does not do what you meant. Examples are a
  variable that is never used, or a value that is rounded although you did not ask for it. Most warnings point at a
  real mistake, so fix them too.

Every code in the range WB1001 to WB2099 is an error. Warnings have their own codes in the WB3 range and in
WB6003.

## Code ranges

The number of a code tells you which part of the check found the problem. The first digit after `WB` names the
group, and the rest of the number places the code inside it. Numbers that are missing from a range, such as WB1008,
are not used by any code.

| Codes | Found while | Typical problems |
|---|---|---|
| WB1001–WB1032 | reading the program text | invalid characters and literals, blocks without their end, `Exit` or `Continue` outside their block |
| WB2001–WB2016 | naming and declaring | undeclared or duplicate names, labels, declarations without a type, the arguments of a call |
| WB2101–WB2132 | checking types | type mismatches, operators, conversions, arrays, constants, `For` and `For Each` loops |
| WB2201–WB2221 | checking classes | inheritance, interfaces, constructors, operators, enums, properties, lambdas, type arguments |
| WB2301 | expanding generics | an error inside one use of a generic class or function |
| WB2401–WB2404 | checking exceptions | `Throw`, `Catch`, and jumps into or out of `Try` blocks |
| WB3001–WB3204 | looking for likely mistakes | the warnings: unused variables, unreachable code, implicit rounding, `ByRef` aliasing |
| WB4001–WB4003 | checking the language level | features this version of WasBas does not support, the structure of modules |
| WB5001–WB5009 | checking limits | nesting depth, source size, program size, compile time |
| WB6002–WB6005 | loading the project | the `wasbas.json` file, the entry file, missing modules; WB6003 is a warning |
| WB9001–WB9003 | inside the compiler | a bug in WasBas; please report it together with the program that caused it |

## Reading an entry

Each entry starts with its code and the message template, which the checker fills in for your program. Under *Cause*,
the entry says when the checker reports the code and what each placeholder stands for. The `basic error=` example
that follows is checked rather than run. The checker must report that code, and it must be the first problem in the
example, so each example is the smallest program that shows exactly this mistake. *Fix* gives the corrected program
and its output.

Some codes come from a project of several files, such as a missing module or an ambiguous name. Their examples show
each file, as chapter [[modules]] describes. A code that a program cannot trigger says so under *Cause* and has no
example.

## WB1001 {#wb-1001}

{{diagnostic WB1001}}

#### Cause
The lexer finds a character that cannot be part of any word, number, text or operator of WasBas. The `{char}`
placeholder is that character, such as `!` or `@`. The lexer skips the character and reads the rest of the line as
usual. Programmers from other languages often write `!` for "not equal", and WasBas writes `<>` for it. The character
`@` directly after a number, as in `5@`, also gives this error.

```basic error=WB1001
Dim n As Integer = 3
If n != 3 Then Print "three"
```

#### Fix
Use `<>` for "not equal". The comparison operators are described in [[operators]].

```basic
Dim n As Integer = 4
If n <> 3 Then Print "not three"
```
```output
not three
```

## WB1002 {#wb-1002}

{{diagnostic WB1002}}

#### Cause
A text starts with a quotation mark, and no closing quotation mark comes before the end of the line or the end of the
file. The error points at the opening quotation mark. A text cannot run onto the next line. Two quotation marks in a
row inside a text stand for one quotation mark, so `""` does not close the text.

```basic error=WB1002
Print "Hello
```

#### Fix
Close the text with a quotation mark at its end:

```basic
Print "Hello"
```
```output
Hello
```

## WB1003 {#wb-1003}

{{diagnostic WB1003}}

#### Cause
A number has a form that the lexer cannot read. The `{text}` placeholder is the number as written, including its
suffix. Typical cases are an exponent without digits, as in `1e`, an underscore that does not stand between two digits,
as in `1_`, a letter that is not a hexadecimal digit after `&H`, and a digit that is not octal after `&O`. A percent
sign after a number with a decimal point, as in `2.5%`, is also malformed. A `!` or `#` suffix is malformed on a number
that starts with `&`.

```basic error=WB1003
Print 2.5%
```

#### Fix
Write the number without the percent sign, and show the percent in the text:

```basic
Dim rate As Double = 2.5
Print rate & " percent"
```
```output
2.5 percent
```

## WB1004 {#wb-1004}

{{diagnostic WB1004}}

#### Cause
A number is too large for the type that it must fit. The `{text}` placeholder is the number as written, and `{type}`
is the type it must fit. A whole number without a suffix must fit `Long`, and a whole number with the suffix `%` must
fit `Integer`. A number with an exponent must fit `Double`, so `1e999` is also too large. The limits of the types are
described in [[types]].

```basic error=WB1004
Print 99999999999999999999
```

#### Fix
Declare a `Long` variable for the value, or choose a value that fits the type:

```basic
Dim population As Long = 9999999999
Print population
```
```output
 9999999999
```

## WB1005 {#wb-1005}

{{diagnostic WB1005}}

#### Cause
A block comment starts with `/'`, and no `'/` closes it later in the file. The comment runs to the end of the file, so
the error points at its start. A block comment may run over several lines, and the line it ends on continues as
usual.

```basic error=WB1005
Print "start"
/' This note is never closed
Print "end"
```

#### Fix
Close the comment with `'/`:

```basic
/' This note is closed '/
Print "start"
```
```output
start
```

## WB1006 {#wb-1006}

{{diagnostic WB1006}}

#### Cause
A line that starts with `'$` is a metacommand. WasBas knows the metacommands `'$DIALECT`, `'$DYNAMIC` and `'$STATIC`.
The `{name}` placeholder is the word after `'$`, as written. A metacommand must be the first thing on its line, and
it is a plain comment everywhere else. For `'$DIALECT` with a value that WasBas does not know, the placeholder holds
the whole line, and `'$DIALECT QB` gives [[WB4001]] instead.

```basic error=WB1006
'$ALIGN
Print "hello"
```

#### Fix
A comment that starts with a space after the quotation mark is an ordinary comment:

```basic
' ALIGN is not a metacommand, so this line is an ordinary comment
Print "hello"
```
```output
hello
```

## WB1007 {#wb-1007}

{{diagnostic WB1007}}

#### Cause
The line continuation `_` joins the next line to the current one, so it must be the last character on its line.
Trailing spaces and tabs are allowed after it. When other text follows `_` on the line, the lexer drops the
underscore and reads the rest of the line as usual.

```basic error=WB1007
Dim total As Integer = 1 _ + 2
Print total
```

#### Fix
Move the underscore to the end of the line, and continue the expression on the next line:

```basic
Dim total As Integer = 1 + _
    2
Print total
```
```output
 3
```

## WB1010 {#wb-1010}

{{diagnostic WB1010}}

#### Cause
The parser needed a particular piece of text and found another one. The `{expected}` placeholder names what the parser
needed, such as `expression`, `variable`, `label`, `'='`, `'As <type>'`, `'In'` or `number or string`. The `{found}`
placeholder names the token that it found: a word or a symbol in quotation marks, `end of line`, `end of file`,
`string literal`, or `number '5'`. A line that stops before its expression is complete is the most common cause. The
error then points at the end of the line.

```basic error=WB1010
Dim total As Integer = 2 +
Print total
```

#### Fix
Write the second operand on the same line:

```basic
Dim total As Integer = 2 + 3
Print total
```
```output
 5
```

## WB1011 {#wb-1011}

{{diagnostic WB1011}}

#### Cause
A statement starts with a token that no statement can start with. The `{found}` placeholder names the token in the same
way as [[WB1010]]: `'='`, `')'`, `number '5'` or `string literal`. A common cause is a line that continues an earlier
assignment after a line break, so that the `=` stands alone at the start of its line. The rest of the line is skipped.

```basic error=WB1011
Dim total As Integer = 0
= 5
Print total
```

#### Fix
Put the name in front of the `=`:

```basic
Dim total As Integer = 0
total = 5
Print total
```
```output
 5
```

## WB1012 {#wb-1012}

{{diagnostic WB1012}}

#### Cause
A statement is complete, but more text follows it on the same line. The `{found}` placeholder is the first token of
that text. The usual cause is a missing `&` between two pieces of text. Another cause is a missing `:` between two
statements on one line.

```basic error=WB1012
Dim score As Integer = 10
Print "Score: " score
```

#### Fix
Join the text and the number with `&`:

```basic
Dim score As Integer = 10
Print "Score: " & score
```
```output
Score: 10
```

## WB1013 {#wb-1013}

{{diagnostic WB1013}}

#### Cause
A block was opened, and the file reached a point where its closing words belong but are missing. The `{opener}`
placeholder is the word that opened the block, such as `If`, `For`, `Do`, `While`, `Select`, `Sub`, `Function`,
`Type`, `Class`, `Enum`, `Interface`, `Property`, `Operator` or `Try`. The `{closer}` placeholder is the word that
should end it: `End If`, `Next`, `Loop`, `Wend`, `End Sub`, and for a `Try` block `Catch or Finally`. A `Sub` that is
still open when the next `Sub` starts gives this error too. The error points at the opening word.

```basic error=WB1013
' Mistake: the block If has no End If
Dim score As Integer = 75
If score >= 50 Then
    Print "pass"
```

#### Fix
Add the closing line after the last statement of the block:

```basic
Dim score As Integer = 75
If score >= 50 Then
    Print "pass"
End If
```
```output
pass
```

## WB1014 {#wb-1014}

{{diagnostic WB1014}}

#### Cause
A closing word appears where no block of its kind is open. The `{closer}` placeholder is the closing word, such as
`End If`, `Next`, `Loop`, `Wend`, `Else`, `ElseIf`, `Catch` or `Finally`, and `{opener}` is the kind of block that it
belongs to. A typical cause is an `End If` that was left behind after an `If` block was removed. The statement is
dropped.

```basic error=WB1014
Dim n As Integer = 1
End If
Print n
```

#### Fix
Remove the stray line, and keep the `If` block with its own `End If`:

```basic
Dim n As Integer = 1
If n = 1 Then
    Print "one"
End If
Print n
```
```output
one
 1
```

## WB1015 {#wb-1015}

{{diagnostic WB1015}}

#### Cause
The name after `Next` is not the variable of the `For` loop that it closes. The `{found}` placeholder is the name after
`Next`, and `{expected}` is the loop variable of the `For`. A `Next` without a name is always accepted, and the name is
optional.

```basic error=WB1015
Dim i As Integer
For i = 1 To 3
    Print i
Next j
```

#### Fix
Write the name of the loop variable after `Next`, or leave the name out:

```basic
Dim i As Integer
For i = 1 To 3
    Print i
Next i
```
```output
 1
 2
 3
```

## WB1016 {#wb-1016}

{{diagnostic WB1016}}

#### Cause
A `Do` loop has its test at both ends: a `Do While` or `Do Until` line, and a `Loop While` or `Loop Until` line. The
loop would test the condition twice, so WasBas allows the test at one end only. The error points at the test on the
`Loop` line.

```basic error=WB1016
Dim n As Integer
Do While n < 3
    n += 1
Loop While n < 3
```

#### Fix
Keep the test at the top only, and let `Loop` stand alone:

```basic
Dim n As Integer
Do While n < 3
    n += 1
Loop
Print n
```
```output
 3
```

## WB1017 {#wb-1017}

{{diagnostic WB1017}}

#### Cause
`Case Else` catches every value that no other `Case` catches, so it must be the last `Case` of its `Select Case`. A
`Case` line after `Case Else` is an error. The error points at the `Case` that comes too late.

```basic error=WB1017
Dim n As Integer = 2
Select Case n
    Case Else
        Print "other"
    Case 2
        Print "two"
End Select
```

#### Fix
Move `Case Else` to the bottom:

```basic
Dim n As Integer = 2
Select Case n
    Case 2
        Print "two"
    Case Else
        Print "other"
End Select
```
```output
two
```

## WB1018 {#wb-1018}

{{diagnostic WB1018}}

#### Cause
An `If` block has its clauses in a fixed order: the `If` line, any number of `ElseIf` lines, and at most one `Else` line,
which comes last. The `{clause}` placeholder is `ElseIf` or `Else`, and it names the clause that stands in the wrong
place. The error points at that clause.

```basic error=WB1018
Dim n As Integer = 1
If n = 1 Then
    Print "one"
Else
    Print "other"
ElseIf n = 2 Then
    Print "two"
End If
```

#### Fix
Put the `ElseIf` before the `Else`:

```basic
Dim n As Integer = 1
If n = 1 Then
    Print "one"
ElseIf n = 2 Then
    Print "two"
Else
    Print "other"
End If
```
```output
one
```

## WB1019 {#wb-1019}

{{diagnostic WB1019}}

#### Cause
A declaration stands where only statements are allowed. The `{kind}` placeholder names the declaration. `Public` and
`Private` are not allowed inside a `Sub`, a `Function` or any other block. `Type` is not allowed inside a `Sub` or a
`Function`. `Class`, `Enum` and `Interface` are not allowed inside a procedure or another block. The error points at
the keyword. Visibility and the types of a module belong to its top level.

```basic error=WB1019
Sub Demo()
    Public count As Integer
End Sub
```

#### Fix
Declare the variable at the top level of the module:

```basic
Dim count As Integer
Sub Demo()
    count = count + 1
End Sub
Demo
Print count
```
```output
 1
```

## WB1020 {#wb-1020}

{{diagnostic WB1020}}

#### Cause
An `Exit` statement names a block that does not surround it. Each kind of `Exit` belongs inside its own block:

| Statement | Must stand inside |
|---|---|
| `Exit For` | a `For` or `For Each` loop |
| `Exit Do` | a `Do` loop |
| `Exit While` | a `While` loop |
| `Exit Sub` | a `Sub` |
| `Exit Function` | a `Function` |
| `Exit Select` | a `Select Case` block |
| `Exit Try` | a `Try` block |

The block may be several levels out: `Exit For` inside a `Do` loop that stands inside a `For` loop leaves the `For`
loop. The error usually follows an edit: a loop changed its kind, a `Sub` became a `Function`, or the `Exit` moved out
of its block. Here a `Sub` became a `Function` and kept its `Exit Sub`:

```basic error=WB1020
' A Sub became a Function, but it still leaves with Exit Sub
Function Half(n As Integer) As Integer
    If n < 0 Then Exit Sub
    Return n \ 2
End Function
Print Half(10)
```

#### Fix
Name the block that the statement stands in. A `Function` can be left with `Exit Function`, but `Return` with a
value is usually clearer, because it states the result:

```basic
' Return leaves the Function with a value
Function Half(n As Integer) As Integer
    If n < 0 Then Return 0
    Return n \ 2
End Function
Print Half(10)
```
```output
 5
```

## WB1021 {#wb-1021}

{{diagnostic WB1021}}

#### Cause
A `Continue` statement names a kind of loop that does not surround it. `Continue For` belongs inside a `For` or
`For Each` loop, `Continue Do` inside a `Do` loop, and `Continue While` inside a `While` loop. The loop may be several
levels out; `Continue` then goes on with the next pass of that loop. Only loops can be continued: `Continue` followed
by any other word, such as `Continue Sub`, is error WB1010 instead.

```basic error=WB1021
' The loop is a While loop, so Continue For has no loop to continue
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue For
    Print n;
Wend
Print
```

#### Fix
Name the kind of loop that the statement stands in:

```basic
' Continue While goes back to the test of the While loop
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue While
    Print n;
Wend
Print
```
```output
 1 3 5 7 9
```

## WB1022 {#wb-1022}

{{diagnostic WB1022}}

#### Cause
A `Return` with a value stands inside a `Sub`. A `Sub` does not return a value, so the value has nothing to go to. The
error points at the `Return`.

```basic error=WB1022
Sub Show()
    Return 5
End Sub
```

#### Fix
Remove the value. If the procedure must return a value, declare it as a `Function` with `As` and a result type, as
chapter [[procedures]] describes:

```basic
Sub Show()
    Print "shown"
    Return
End Sub
Show
```
```output
shown
```

## WB1023 {#wb-1023}

{{diagnostic WB1023}}

#### Cause
A `Return` without a value stands inside a `Function`. A `Function` must return a value, so the `Return` needs one. The
error points at the `Return`.

```basic error=WB1023
Function Half(n As Integer) As Integer
    If n < 0 Then Return
    Return n \ 2
End Function
Print Half(10)
```

#### Fix
Give the `Return` the value that the caller expects:

```basic
Function Half(n As Integer) As Integer
    If n < 0 Then Return 0
    Return n \ 2
End Function
Print Half(10)
```
```output
 5
```

## WB1024 {#wb-1024}

{{diagnostic WB1024}}

#### Cause
A `Return` stands outside every `Sub` and `Function`, for example at the top level of a module. A `Return` ends a
procedure, and at the top level there is no procedure to end. The error points at the `Return`.

```basic error=WB1024
Print "start"
Return
```

#### Fix
Put the `Return` inside a `Sub`, and call the `Sub`:

```basic
Sub Finish()
    Print "finished"
    Return
End Sub
Finish
```
```output
finished
```

## WB1025 {#wb-1025}

{{diagnostic WB1025}}

#### Cause
An `Option` statement names an option that WasBas does not know. The `{name}` placeholder is the name as written. The
two options are `Explicit`, with `On` or `Off`, and `Checked`, with `On` or `Off`. The statements are described in
[[structure]]. Names such as `Strict` are not options of WasBas.

```basic error=WB1025
Option Strict On
Print "hello"
```

#### Fix
Use `Option Explicit On`, or leave out the statement:

```basic
Option Explicit On
Print "hello"
```
```output
hello
```

## WB1026 {#wb-1026}

{{diagnostic WB1026}}

#### Cause
An `Option` statement stands after another statement. Only comments and blank lines may come before the `Option` lines
of the file. The error points at the `Option` keyword.

```basic error=WB1026
Print "hello"
Option Checked On
```

#### Fix
Move the `Option` statement to the top of the file:

```basic
Option Checked On
Print "hello"
```
```output
hello
```

## WB1027 {#wb-1027}

{{diagnostic WB1027}}

#### Cause
A single-line `If` takes only simple statements after `Then`. The `{kind}` placeholder names the statement that cannot
stand there: `For`, `Do`, `While`, `Select`, `Sub`, `Function`, `Type`, `Try`, `Class`, `Interface`, `Enum`,
`Property` or `Operator`. Those statements need their own lines, with their closing words. The error points at the
keyword.

```basic error=WB1027
Dim x As Integer = 1
If x > 0 Then While x < 3
```

#### Fix
Put the loop on its own lines as a block `If`, or write the statement that the single line needs:

```basic
Dim x As Integer = 1
If x > 0 Then Print "positive"
```
```output
positive
```

## WB1028 {#wb-1028}

{{diagnostic WB1028}}

#### Cause
A `Case` line stands outside a `Select Case` block. Each `Case` belongs to a `Select Case`, and written inside an `If`
block it has no block to belong to. The error points at the `Case`.

```basic error=WB1028
Dim n As Integer = 2
If n = 2 Then
    Case 2
        Print "two"
End If
```

#### Fix
Write `Select Case n` where the `If` stands, as chapter [[control-flow]] describes:

```basic
Dim n As Integer = 2
Select Case n
    Case 2
        Print "two"
End Select
```
```output
two
```

## WB1029 {#wb-1029}

{{diagnostic WB1029}}

#### Cause
A field of a `Type` has no `As` clause. The `{name}` placeholder is the name of the field. Every field needs its type,
so the line must read `name As type`, as chapter [[user-types]] describes.

```basic error=WB1029
Type Point
    x
End Type
Print "point"
```

#### Fix
Give the field its type:

```basic
Type Point
    x As Integer
End Type
Dim p As Point
p.x = 3
Print p.x
```
```output
 3
```

## WB1030 {#wb-1030}

{{diagnostic WB1030}}

#### Cause
An `Import` statement stands after another statement. The `Import` statements must come before all other statements of
the file, except the `Option` statements. The checker drops the misplaced `Import`, so the names of that module are not
available in the file. The error points at the `Import` keyword.

```basic error=WB1030 title="An Import after a statement"
' Mistake: Import must come before every other statement
Print "starting"
Import Helper
```

#### Fix
Move the `Import` to the top of the file. The example below has a second file, so it is a project, as chapter
[[modules]] describes:

```basic project="wb1030-fix" file="main.bas"
Import Helper
Print "starting"
Hello
```
```basic project="wb1030-fix" file="helper.bas"
Public Sub Hello()
    Print "hello from the helper"
End Sub
```
```output
starting
hello from the helper
```

## WB1031 {#wb-1031}

{{diagnostic WB1031}}

#### Cause
A word stands in a block where it is not allowed. The `{member}` placeholder is the word, and `{container}` names the
block that is open, such as `Class 'Counter'`, `Enum 'Color'` or `Interface 'Shape'`. A class body takes fields,
procedures, properties and operators, and an enum takes member names only. An interface takes method and property
headers. A statement such as `Print` inside a class body, or an `Inherits` line after the first member, is therefore
an error. The error points at the word.

```basic error=WB1031
Enum Color
    Red
    Print "not a member"
End Enum
```

#### Fix
Keep only member names in the enum, and use the enum in a statement:

```basic
Enum Color
    Red
    Green
End Enum
Dim choice As Color = Color.Green
If choice = Color.Green Then Print "green"
```
```output
green
```

## WB1032 {#wb-1032}

{{diagnostic WB1032}}

#### Cause
A positional argument follows a named argument in a call. Named arguments, written with `:=`, may follow the
positional ones, and they may come in any order. A positional argument after a named one has no clear parameter, so
the error points at that argument. The rules of named arguments are described in chapter [[procedures]].

```basic error=WB1032
Sub Greet(who As String, Optional greeting As String = "Hello")
    Print greeting & ", " & who
End Sub
Greet greeting:="Hi", "Bob"
```

#### Fix
Put the positional argument first, and the named argument after it:

```basic
Sub Greet(who As String, Optional greeting As String = "Hello")
    Print greeting & ", " & who
End Sub
Greet "Bob", greeting:="Hi"
```
```output
Hi, Bob
```

## WB2001 {#wb-2001}

{{diagnostic WB2001}}

#### Cause
A name is used but never declared. The `{name}` placeholder is the name as written. With `Option Explicit On`, which is
the default, every name must be declared before its first use. A misspelled name is the usual cause. Names that begin
with two underscores are reserved for WasBas, so declaring one of them gives this error too. With `Option Explicit Off`
an undeclared name becomes a `Double` at its first use, as described in [[types]].

```basic error=WB2001
Dim total As Integer = 5
Print totl
```

#### Fix
Write the name as it was declared:

```basic
Dim total As Integer = 5
Print total
```
```output
 5
```

## WB2002 {#wb-2002}

{{diagnostic WB2002}}

#### Cause
A name is declared twice in the same scope. The `{name}` placeholder is the name. The scope may be a block, the parameter
list of a `Sub` or `Function`, the fields of a `Type`, or the top level of a module. The second declaration is the
error, and the first one keeps its meaning. Procedures with the same name but different parameters are overloads, and
they are not an error of this kind; [[WB2125]] describes the case of identical parameter lists.

```basic error=WB2002
Dim a As Integer = 1
Dim a As Long = 2
Print a
```

#### Fix
Give the second variable its own name:

```basic
Dim a As Integer = 1
Dim b As Long = 2
Print a + b
```
```output
 3
```

## WB2003 {#wb-2003}

{{diagnostic WB2003}}

#### Cause
The name on the left of `=`, or the target of an `Input`, has no storage that can change. The `{name}` placeholder is
the name. A `Const` constant cannot be assigned, and neither can the name of a `Sub` or `Function`, or a read-only
member of a class. The name must be a variable, a parameter or a result variable.

```basic error=WB2003
Const Limit = 10
Limit = 20
```

#### Fix
Declare a variable with `Dim` when the value must change:

```basic
Dim limit As Integer = 10
limit = 20
Print limit
```
```output
 20
```

## WB2004 {#wb-2004}

{{diagnostic WB2004}}

#### Cause
A statement calls a name that is not a `Sub` or `Function`. The `{name}` placeholder is the name. A statement that
starts with a name and has no `=` is a call of a `Sub`. A name with parentheses in an expression is a call of a
`Function`. A variable called with arguments gives this error, because a variable is not a procedure. The error
points at the name.

```basic error=WB2004
Dim score As Integer = 0
score 10
Print score
```

#### Fix
If you meant to assign the value, write the `=`:

```basic
Dim score As Integer = 0
score = 10
Print score
```
```output
 10
```

## WB2005 {#wb-2005}

{{diagnostic WB2005}}

#### Cause
A `Sub` is used where a value is needed, for example on the right of `=` or as the initial value of a `Dim`. The
`{name}` placeholder is the name of the `Sub`. Only a `Function` returns a value. The error points at the name.

```basic error=WB2005
Sub Greet()
    Print "hi"
End Sub
Dim message = Greet
Print message
```

#### Fix
Declare the procedure as a `Function`, and call it with its parentheses:

```basic
Function Greeting() As String
    Return "hi"
End Function
Dim message = Greeting()
Print message
```
```output
hi
```

## WB2006 {#wb-2006}

{{diagnostic WB2006}}

#### Cause
The `{name}` placeholder is a name that is not a type. The usual causes are a misspelled type name and a type from
another language. The built-in types of WasBas are described in [[types]], and a class, a `Type` or an enum that you
declare is a type too.

```basic error=WB2006
Dim b As Byte = 1
Print b
```

#### Fix
Use a type that WasBas has, such as `Integer` for a whole number:

```basic
Dim b As Integer = 1
Print b
```
```output
 1
```

## WB2007 {#wb-2007}

{{diagnostic WB2007}}

#### Cause
A `GoTo` names a label that does not exist in the same procedure. The `{name}` placeholder is the name after `GoTo`. A
label is a name followed by a colon at the start of a line. The error points at the name after `GoTo`.

```basic error=WB2007
Print "start"
GoTo Finish
Done:
Print "done"
```

#### Fix
Jump to the label that exists:

```basic
Print "start"
GoTo Done
Done:
Print "done"
```
```output
start
done
```

## WB2008 {#wb-2008}

{{diagnostic WB2008}}

#### Cause
Two labels in the same procedure have the same name. The `{name}` placeholder is that name. The error points at the
second label, and a `GoTo` to that name would not know which label it means.

```basic error=WB2008
Start:
Print "one"
Start:
Print "two"
```

#### Fix
Give the second label its own name:

```basic
Start:
Print "one"
Finish:
Print "two"
```
```output
one
two
```

## WB2009 {#wb-2009}

{{diagnostic WB2009}}

#### Cause
A declaration gives no type and no initial value, so the checker cannot tell which type the name should have. The
`{name}` placeholder is the name. The declaration may be a `Dim` without `As` and without an initializer, a parameter
without `As`, or a `Function` without an `As` clause for its result. The error points at the name.

```basic error=WB2009
Dim x
Print x
```

#### Fix
Add `As` and a type:

```basic
Dim x As Integer
Print x
```
```output
 0
```

## WB2010 {#wb-2010}

{{diagnostic WB2010}}

#### Cause
A call gives too many or too few arguments. The `{name}` placeholder is the procedure or builtin that is called. The
`{expected}` placeholder is the number of arguments it takes, such as `1`, `4 to 5` or `2 or more`, and `{got}` is the
number that the call gives. Optional parameters may be left out, and every required parameter must be given. Named
arguments count as arguments too. The arguments of a builtin are described in its entry in Part V.

```basic error=WB2010
Function Square(n As Integer) As Integer
    Return n * n
End Function
Print Square(1, 2)
```

#### Fix
Give the function one argument:

```basic
Function Square(n As Integer) As Integer
    Return n * n
End Function
Print Square(3)
```
```output
 9
```

## WB2011 {#wb-2011}

{{diagnostic WB2011}}

#### Cause
A builtin or an overloaded procedure is called with arguments that none of its versions accepts. The `{name}`
placeholder is the name, and `{args}` lists the types of the arguments that the call gives, such as `Integer, Integer`.
A typical case is a builtin that needs text, such as `Left`, which is given a number as its first argument, as the example shows. The error points at the name.

```basic error=WB2011
Dim s As String = Left(1, 2)
Print s
```

#### Fix
Give the function text as its first argument:

```basic
Dim s As String = Left("hello", 2)
Print s
```
```output
he
```

## WB2012 {#wb-2012}

{{diagnostic WB2012}}

#### Cause
Once a parameter is `Optional`, every parameter after it must be `Optional` too. The `{name}` placeholder is the first
parameter that is required and stands after an optional one. The error points at that parameter. The rule of optional
parameters is described in chapter [[procedures]].

```basic error=WB2012
Sub Shout(Optional times As Integer = 2, text As String)
    Print text
End Sub
```

#### Fix
Put the required parameter first, and the optional one after it:

```basic
Sub Shout(text As String, Optional times As Integer = 2)
    Dim i As Integer
    For i = 1 To times
        Print text
    Next
End Sub
Shout "hi", 2
```
```output
hi
hi
```

## WB2013 {#wb-2013}

{{diagnostic WB2013}}

#### Cause
An `Optional` parameter has no default value, or its default is not a constant. The `{name}` placeholder is the
parameter. A default such as a function call is not a constant. A default that names a variable gives [[WB2001]]
instead, because the variable is not in scope where the parameter is declared.

```basic error=WB2013
Sub Show(Optional text As String)
    Print text
End Sub
```

#### Fix
Give the parameter a literal default:

```basic
Sub Show(Optional text As String = "none")
    Print text
End Sub
Show "hello"
```
```output
hello
```

## WB2014 {#wb-2014}

{{diagnostic WB2014}}

#### Cause
The target of a statement must be a variable, an array element or a field. The `{what}` placeholder names the
statement: `Assignment`, `Input`, `Line Input` or `Read`. A call of a `Function` or any other expression is not a
target, and the error points at it.

```basic error=WB2014
Function Area(side As Integer) As Integer
    Return side * side
End Function
Area(2) = 5
```

#### Fix
Read the result of the call into a variable, and assign to the variable:

```basic
Function Area(side As Integer) As Integer
    Return side * side
End Function
Dim result As Integer = Area(2)
Print result
```
```output
 4
```

## WB2015 {#wb-2015}

{{diagnostic WB2015}}

#### Cause
A `ByRef` parameter must receive a variable of exactly the same type. The `{param}` placeholder is the parameter, `{to}`
is its type, and `{from}` is the type of the argument. The argument is copied back into the variable after the call,
so the types must match. The error points at the argument.

```basic error=WB2015
Sub Take(ByRef v As Long)
    v = 1
End Sub
Dim n As Integer
Take n
```

#### Fix
Declare the variable with the type of the parameter:

```basic
Sub Take(ByRef v As Long)
    v = 1
End Sub
Dim n As Long
Take n
Print n
```
```output
 1
```

## WB2016 {#wb-2016}

{{diagnostic WB2016}}

#### Cause
`Static` declares a variable that keeps its value between calls, and it is allowed only inside a `Sub` or a `Function`.
A `Static` at the top level of a module has no procedure to keep a value for. The error points at the keyword.

```basic error=WB2016
Static total As Integer
total = total + 1
Print total
```

#### Fix
Move the declaration into a `Sub`, and call the `Sub` twice:

```basic
Sub Tick()
    Static total As Integer
    total = total + 1
    Print total
End Sub
Tick
Tick
```
```output
 1
 2
```

## WB2101 {#wb-2101}

{{diagnostic WB2101}}

#### Cause
A value has a type that does not convert to the type the place needs. The message gives both types. `{from}` is the
type of the value, and `{to}` is the type that the place needs. The check reports this code in these places:

- an argument of a `Sub` or `Function` call, or of a constructor, whose parameter has another type;
- a `Return` value whose type differs from the `As` type of the `Function`;
- a `For` start, end or step value that does not convert to the loop variable;
- an `Optional` parameter whose default value has the wrong type;
- the `Set` accessor of a property whose parameter has another type than the property;
- the target of `Input` or `Read` when it is not a number or a `String`;
- a value that `Print` cannot show, such as an object of a class or a `TYPE` value.

An assignment or an initial value reports [[WB2104]] instead. A number that loses data, such as a `Long` stored in an
`Integer`, reports [[WB2105]].

```basic error=WB2101
' Twice needs a number, and "21" is text
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print Twice("21")
```

#### Fix
Pass a number, as in `Twice(21)`. When the number comes as text, for example from `Input`, read it with `Val` and
convert it, as chapter [[input]] shows:

```basic
' Twice takes a number, so the argument is a number
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print "twice: " & Twice(21)
```
```output
twice: 42
```

## WB2102 {#wb-2102}

{{diagnostic WB2102}}

#### Cause
An operator does not accept the two types it is given. `{op}` is the operator symbol, and `{left}` and `{right}` are
the types of its operands. `+` joins two `String` values, and the arithmetic operators work on numbers. So a `+` between
a `String` and a number is an error, and so is a `-` between two `String` values. The same message appears for a `Case`
value that the subject cannot be compared with, and for an enum compared with a number.

The `&` operator joins text and numbers, and it converts the numbers for you. Chapter [[operators]] lists the operators
and the types that each one takes.

```basic error=WB2102
Dim total As Integer = 5
Print "Total: " + total
```

#### Fix
Use `&` to join text and a number:

```basic
Dim total As Integer = 5
Print "Total: " & total
```
```output
Total: 5
```

## WB2103 {#wb-2103}

{{diagnostic WB2103}}

#### Cause
A unary operator does not accept the type of its operand. `{op}` is the operator and `{type}` is the type of the
operand. The sign operators `-` and `+` need a number, and `Not` needs a Boolean or an integer type. A `String` takes
neither, so `-name` for a `String` variable is an error. Operators that a class declares with `Operator` are checked
against their declaration instead, see [[enums-operators]].

```basic error=WB2103
Dim name As String = "Ada"
Print -name
```

#### Fix
Negate a number. The value must be a number before the minus sign is applied:

```basic
Dim count As Integer = 3
Print "minus: " & -count
```
```output
minus: -3
```

## WB2104 {#wb-2104}

{{diagnostic WB2104}}

#### Cause
A value is stored in a place of another type. The message gives the type of the value as `{from}` and the type of the
place as `{to}`. This is the code for an assignment, for the initial value of a `Dim`, and for the target
of `Line Input`, which must be a `String`. It also appears when an array literal has an element that does not fit the
element type, and when a `Dim` name with `()` takes an initial value that is not an array of that rank.

Text and numbers never convert by themselves, so assigning a `String` to an `Integer` is this error. Assigning a number
to an enum variable is also this error. Use `CType` for an explicit conversion, as chapter [[enums-operators]] shows.

```basic error=WB2104
Dim count As Integer = "three"
Print count
```

#### Fix
Store a number in the `Integer`:

```basic
Dim count As Integer = 3
Print "count: " & count
```
```output
count: 3
```

## WB2105 {#wb-2105}

{{diagnostic WB2105}}

#### Cause
A value of a wider type is stored in a narrower one, and the value may lose data. The message gives the types, and
`{fn}` names the explicit conversion that says you accept the loss. The conversion functions are `CInt` for an
`Integer`, `CLng` for a `Long`, `CSng` for a `Single` and `CDbl` for a `Double`. The order from narrow to wide is
`Integer`, `Long`, `Single` and `Double`.

Some conversions are allowed without the message. A constant that fits in the narrower type is accepted, and a
`Double` stored in a whole-number type is rounded with the warning [[WB3101]]. A compound assignment such as
`count += big` reports this code when the result does not fit the target. The message is the same for a `Double`
stored in a `Single`.

```basic error=WB2105
Dim big As Long = 5
Dim small As Integer = big
Print small
```

#### Fix
Say that you accept the conversion with `CInt`:

```basic
Dim big As Long = 5
Dim small As Integer = CInt(big)
Print "small: " & small
```
```output
small: 5
```

## WB2106 {#wb-2106}

{{diagnostic WB2106}}

#### Cause
A condition must be a Boolean or a number. `{type}` is the type of the condition that the statement tests. An `If`,
`ElseIf`, `While` or `Do` loop test with a `String` gives this error, because a `String` is neither. Write a comparison
such as `answer = "yes"`, which gives a Boolean. Chapter [[decisions]] describes the conditions.

```basic error=WB2106
Dim answer As String = "yes"
If answer Then Print "confirmed"
```

#### Fix
Compare the text with the value that you expect:

```basic
Dim answer As String = "yes"
If answer = "yes" Then Print "confirmed"
```
```output
confirmed
```

## WB2107 {#wb-2107}

{{diagnostic WB2107}}

#### Cause
A name is followed by parentheses and a subscript, but the name is not an array. `{name}` is the name. A variable that
holds one value, such as an `Integer`, cannot be indexed. The same message comes from `ReDim` and `Erase` when they name
something other than an array. Declare the array with bounds, or with `()` for a dynamic array, as chapter
[[arrays]] shows.

```basic error=WB2107
Dim score As Integer = 10
Print score(1)
```

#### Fix
Declare the name as an array with bounds, and then index it:

```basic
Dim scores(3) As Integer
scores(1) = 10
Print "second: " & scores(1)
```
```output
second: 10
```

## WB2108 {#wb-2108}

{{diagnostic WB2108}}

#### Cause
An array is indexed with a different number of subscripts than its dimensions. `{name}` is the array, `{expected}` is
the number of its dimensions, and `{got}` is the number of subscripts in the expression. Each dimension takes one
subscript, and the subscripts are separated by commas, as in `grid(2, 3)`. Chapter [[arrays]] describes the dimensions.

```basic error=WB2108
Dim grid(3, 3) As Integer
Print grid(1)
```

#### Fix
Give one subscript for each dimension:

```basic
Dim grid(3, 3) As Integer
grid(1, 2) = 7
Print "cell: " & grid(1, 2)
```
```output
cell: 7
```

## WB2109 {#wb-2109}

{{diagnostic WB2109}}

#### Cause
The bounds of an array field in a `TYPE` are part of the size of the `TYPE`, so the compiler needs them when the
program is compiled. `{name}` is the field. A bound must be a constant. A number or a `Const` is accepted, and a
function call such as `Len("abc")` is not, because the compiler does not run functions while it compiles. Chapter
[[user-types]] describes the fields of a
`TYPE`.

```basic error=WB2109
Type Board
    cells(Len("abc")) As Integer
End Type
```

#### Fix
Name the size in a `Const`, and use the constant as the bound:

```basic
Const Size = 8
Type Board
    cells(Size) As Integer
End Type
Dim b As Board
b.cells(3) = 7
Print "cell: " & b.cells(3)
```
```output
cell: 7
```

## WB2110 {#wb-2110}

{{diagnostic WB2110}}

#### Cause
A field is read or written through a `TYPE` value, but the `TYPE` has no field of that name. `{type}` is the name of the
`TYPE`, and `{field}` is the name that the program uses. Names are not case sensitive, so `Y` finds the field `y`. A
different spelling, or a field that was never declared, gives this error. Chapter [[user-types]] shows the fields of a
`TYPE`.

```basic error=WB2110
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
p.z = 3
```

#### Fix
Use the fields that the `TYPE` declares:

```basic
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
p.x = 3
p.y = 4
Print "point: " & p.x & ", " & p.y
```
```output
point: 3, 4
```

## WB2111 {#wb-2111}

{{diagnostic WB2111}}

#### Cause
A dot follows a value that has no fields and no members. `{type}` is the type of the value before the dot. The dot
works on `TYPE` values, on objects of classes and interfaces, and on the names of modules and enums. After a plain value,
such as a number or a `String`, it has no meaning, so the compiler reports this code.

```basic error=WB2111
Dim count As Integer = 3
Print "size: " & count.Size
```

#### Fix
Use the value itself, or read the member of the object that holds it:

```basic
Dim count As Integer = 3
Print "size: " & count
```
```output
size: 3
```

## WB2112 {#wb-2112}

{{diagnostic WB2112}}

#### Cause
A `Const` declaration, the initial value of a `Static` variable and a constant member of a class need a value that is
known when the program is compiled. A call to a builtin, such as `Millisecs`, has no value at that time. A variable
in the expression is not visible in a `Const` initializer either, and it gives [[WB2001]] instead of this code. Use a
number, or another `Const`, in the expression. The constant rules are in chapter [[variables]].

```basic error=WB2112
' A constant needs a value that is known when the program is compiled; a call to a builtin is not
Const Start = Millisecs()
Print "start: " & Start
```

#### Fix
Give the constant a number:

```basic
Const Start = 100
Print "start: " & Start
```
```output
start: 100
```

## WB2113 {#wb-2113}

{{diagnostic WB2113}}

#### Cause
A constant value does not fit in the type it is given to. `{type}` is that type. A literal is a constant, and so is the
result of folding a constant expression. A literal with the magnitude one past the largest value of its type is accepted
only directly after a minus sign, as chapter [[types]] explains. A `Long` literal such as `3000000000` does not fit in an
`Integer`, so this error comes with the `Integer` type. The constant folding of an overflow in a `Const` gives the same
message.

```basic error=WB2113
Dim i As Integer = 3000000000
Print i
```

#### Fix
Use a `Long` for the larger value:

```basic
Dim i As Long = 3000000000
Print "value: " & i
```
```output
value: 3000000000
```

## WB2114 {#wb-2114}

{{diagnostic WB2114}}

#### Cause
A constant expression divides by zero, so it has no value. The integer division operator `\` is the case that this
entry shows: `10 \ 0` in a `Const` cannot be computed while the program is compiled. At run time the same division
stops the program with runtime error 11, unless a `Try` block catches it, as chapter [[errors]] shows.

```basic error=WB2114
Const Share = 10 \ 0
Print "share: " & Share
```

#### Fix
Divide by a number that is not zero:

```basic
Const Share = 10 \ 2
Print "share: " & Share
```
```output
share: 5
```

## WB2115 {#wb-2115}

{{diagnostic WB2115}}

#### Cause
The variable of a `For` loop must be a numeric variable, such as an `Integer`, a `Long`, a `Single` or a `Double`. A
`String`, a `Boolean` or a `Const` as the loop variable gives this error. A `Next` that names another variable is
reported as [[WB1015]] instead. Chapter [[loops]] describes the loop.

```basic error=WB2115
Dim label As String
For label = 1 To 3
    Print label
Next
```

#### Fix
Declare the loop variable as a number:

```basic
Dim index As Integer
For index = 1 To 3
    Print "pass " & index
Next
```
```output
pass 1
pass 2
pass 3
```

## WB2116 {#wb-2116}

{{diagnostic WB2116}}

#### Cause
A `ReDim` names an array with fixed bounds, such as `Dim f(3) As Integer`. Only a dynamic array, declared with `()`
and no bounds, can be resized. `{name}` is the array. A fixed array keeps its bounds for its whole life. Chapter
[[arrays]] describes both kinds of array.

```basic error=WB2116
Dim f(3) As Integer
ReDim f(5)
```

#### Fix
Declare the array as dynamic, allocate it with `ReDim`, and resize it:

```basic
Dim f() As Integer
ReDim f(3)
ReDim f(5)
Print "upper: " & UBound(f)
```
```output
upper: 5
```

## WB2117 {#wb-2117}

{{diagnostic WB2117}}

#### Cause
A `ReDim` gives an array a different number of dimensions from the one it was declared with. `{name}` is the array,
`{from}` is its number of dimensions, and `{to}` is the number of dimensions in the `ReDim`. The declaration `Dim m(,)`
has two dimensions, so a `ReDim m(3)` with one subscript is an error. Resizing keeps the rank, and only the bounds
change.

```basic error=WB2117
Dim m(,) As Integer
ReDim m(3)
```

#### Fix
Give the `ReDim` one subscript for each dimension:

```basic
Dim m(,) As Integer
ReDim m(3, 3)
m(2, 3) = 7
Print "cell: " & m(2, 3)
```
```output
cell: 7
```

## WB2118 {#wb-2118}

{{diagnostic WB2118}}

#### Cause
A `TYPE` contains itself, either directly or through another `TYPE` or through a fixed array field. The size of such a
`TYPE` would be infinite, because each value would hold another value of the same kind. `{name}` is the `TYPE` at which
the cycle was found. For a structure that links to another item of its own kind, use a `Class`: an object of a class
is a reference, so the field holds only a link. Chapter [[classes]] describes objects.

```basic error=WB2118
Type Node
    Value As Integer
    Child As Node
End Type
```

#### Fix
Declare the structure as a class, so that the field holds a reference to another object:

```basic
Class Node
    Public Value As Integer
    Public Child As Node
End Class
Dim second As New Node()
second.Value = 2
Dim first As New Node()
first.Value = 1
first.Child = second
Print "child: " & first.Child.Value
```
```output
child: 2
```

## WB2119 {#wb-2119}

{{diagnostic WB2119}}

#### Cause
Two imported modules each have a `Public` name of the same spelling, and the program uses the name without a module
name in front of it. The compiler cannot tell which one is meant. `{name}` is the name, and `{modules}` lists the modules
that have it, separated by commas. A `Public` type name in two modules gives the same error. Put the module name in
front of the name, as in `Alpha.Label()`, as chapter [[modules]] shows.

```basic error=WB2119 project="a2-ambiguous" file="main.bas"
Import Alpha
Import Beta
Print Label()
```
```basic project="a2-ambiguous" file="alpha.bas"
Public Function Label() As String
    Return "from alpha"
End Function
```
```basic project="a2-ambiguous" file="beta.bas"
Public Function Label() As String
    Return "from beta"
End Function
```

#### Fix
Qualify each use with the module that it comes from:

```basic project="a2-ambiguous-fix" file="main.bas"
Import Alpha
Import Beta
Print Alpha.Label()
Print Beta.Label()
```
```basic project="a2-ambiguous-fix" file="alpha.bas"
Public Function Label() As String
    Return "from alpha"
End Function
```
```basic project="a2-ambiguous-fix" file="beta.bas"
Public Function Label() As String
    Return "from beta"
End Function
```
```output
from alpha
from beta
```

## WB2120 {#wb-2120}

{{diagnostic WB2120}}

#### Cause
A name is used with a module name in front of it, such as `Helper.Total`, and the module has no `Public` declaration of
that name. `{module}` is the module and `{name}` is the name. The name may be misspelled, or the module may not declare
it at all. When the module does declare the name, but without `Public`, the compiler reports [[WB2121]] instead. A
qualified `TYPE` name that the module does not have gives this code too.

```basic error=WB2120 project="a2-no-member" file="main.bas"
Import Helper
Print Helper.Total
```
```basic project="a2-no-member" file="helper.bas"
Public Dim value As Integer = 7
```

#### Fix
Use the name that the module declares, which is `value`:

```basic project="a2-no-member-fix" file="main.bas"
Import Helper
Print "value: " & Helper.value
```
```basic project="a2-no-member-fix" file="helper.bas"
Public Dim value As Integer = 7
```
```output
value: 7
```

## WB2121 {#wb-2121}

{{diagnostic WB2121}}

#### Cause
A name is declared `Private` in the module that holds it, and another module uses it through the module name. `{name}`
is the name and `{module}` is the module. A name at the top level of a module is `Private` unless it is marked `Public`,
so other modules cannot read it. Chapter [[modules]] describes `Public` and `Private`.

```basic error=WB2121 project="a2-private" file="main.bas"
Import Helper
Print Helper.secret
```
```basic project="a2-private" file="helper.bas"
Private Dim secret As Integer = 42

Public Function Hint() As Integer
    Return secret
End Function
```

#### Fix
Mark the variable `Public`, so that the importing module may read it:

```basic project="a2-private-fix" file="main.bas"
Import Helper
Print "secret: " & Helper.secret
```
```basic project="a2-private-fix" file="helper.bas"
Public Dim secret As Integer = 42
```
```output
secret: 42
```

## WB2122 {#wb-2122}

{{diagnostic WB2122}}

#### Cause
A member is read or called on a value whose type has no member of that name. `{type}` is the type and `{name}` is the
member name. `Err` has only the members `Number` and `Description`, so `{type}` is `Err` here and `{name}` is `Message`.
The text of a caught error comes from `Err.Description`, or from the exception object that a `Catch` clause with a name
receives. Chapter [[errors]] describes `Err` and the exception objects.

```basic error=WB2122
Dim a As Integer = 10
Dim b As Integer = 0
Try
    Print a \ b
Catch
    Print Err.Message
End Try
```

#### Fix
Read `Err.Number` and `Err.Description`, which describe the caught error:

```basic
Dim a As Integer = 10
Dim b As Integer = 0
Try
    Print a \ b
Catch
    Print "caught " & Err.Number & ": " & Err.Description
End Try
```
```output
caught 11: Division by zero
```

## WB2123 {#wb-2123}

{{diagnostic WB2123}}

#### Cause
A member is used from code that its access does not allow. `{name}` is the member, `{access}` is its access, such as
`Private` or `Protected`, and `{type}` is the class or `TYPE` that declares it. A `Private` member is visible only inside
its own class. A `Protected` member is visible also inside the classes that inherit from it. A constructor that is not
`Public` gives this code when `New` is used from outside. Chapter [[classes]] describes access.

```basic error=WB2123
Class Account
    Private balance As Integer
End Class

Dim acc As New Account
Print acc.balance
```

#### Fix
Read or change the value through a `Public` method, as the class does with `Total`:

```basic
Class Account
    Private balance As Integer
    Public Sub Deposit(amount As Integer)
        balance += amount
    End Sub
    Public Function Total() As Integer
        Return balance
    End Function
End Class

Dim acc As New Account
acc.Deposit(40)
Print "total: " & acc.Total()
```
```output
total: 40
```

## WB2124 {#wb-2124}

{{diagnostic WB2124}}

#### Cause
A call matches two or more overloads of the same name equally well, so the compiler cannot choose one. `{name}` is the
name of the procedure and `{count}` is the number of overloads that fit. The compiler prefers the overload whose
parameter types match the arguments exactly. Otherwise it accepts one that needs only widening conversions, such as an
`Integer` passed as a `Double`. When two overloads each need a widening in a different argument, neither is better, and
the call is ambiguous. The example below has that situation, with both arguments `Integer` values.

```basic error=WB2124
Sub Show(a As Integer, b As Double)
    Print "int, double"
End Sub
Sub Show(a As Double, b As Integer)
    Print "double, int"
End Sub
Show 1, 2
```

#### Fix
Pass a `Double` as the second argument. Then only the first overload fits exactly:

```basic
Sub Show(a As Integer, b As Double)
    Print "int, double"
End Sub
Sub Show(a As Double, b As Integer)
    Print "double, int"
End Sub
Show 1, 2.5
```
```output
int, double
```

## WB2125 {#wb-2125}

{{diagnostic WB2125}}

#### Cause
Two procedures have the same name and the same parameter types, so a call could not tell them apart. `{name}` is the
name that is declared twice. Overloads differ in the types of their parameters. The names of the parameters do not
make two overloads different. The error is reported at the second declaration. Chapter [[procedures]] describes
procedures and their parameters.

```basic error=WB2125
Sub Greet(name As String)
    Print "hello " & name
End Sub
Sub Greet(who As String)
    Print "hi " & who
End Sub
```

#### Fix
Give the second procedure a parameter of another type:

```basic
Sub Greet(name As String)
    Print "hello " & name
End Sub
Sub Greet(count As Integer)
    Print "hello " & count & " times"
End Sub
Greet "Ada"
Greet 2
```
```output
hello Ada
hello 2 times
```

## WB2126 {#wb-2126}

{{diagnostic WB2126}}

#### Cause
A named argument, such as `z:=3`, names a parameter that the procedure does not have. `{proc}` is the procedure, and
`{name}` is the name in the call. Names of parameters are matched without regard to case. The same message comes from a
named argument of a builtin function. Check the spelling against the declaration, and see chapter [[procedures]] for
named arguments.

```basic error=WB2126
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print Pick(1, z:=3)
```

#### Fix
Name a parameter that the procedure declares:

```basic
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print "pick: " & Pick(1, y:=3)
```
```output
pick: 4
```

## WB2127 {#wb-2127}

{{diagnostic WB2127}}

#### Cause
The same parameter receives two arguments. This happens when a positional argument and a named argument both give the
value of one parameter, or when two named arguments name the same parameter. `{name}` is the parameter. Each parameter
takes one argument, so one of the two must go.

```basic error=WB2127
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print Pick(1, x:=3)
```

#### Fix
Give each parameter one argument. Here both arguments are named:

```basic
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print "pick: " & Pick(x:=1, y:=3)
```
```output
pick: 4
```

## WB2128 {#wb-2128}

{{diagnostic WB2128}}

#### Cause
A `ParamArray` parameter must be the last parameter, and it must be a one-dimensional array. The `ParamArray` collects
all the arguments that are left over, so a parameter after it could never receive a value. The error is reported at the
parameter that is wrong. Chapter [[procedures]] describes `ParamArray`.

```basic error=WB2128
Sub AddUp(ParamArray values() As Integer, label As String)
    Print "sum"
End Sub
```

#### Fix
Put the `ParamArray` last, and add up the values in a loop:

```basic
Sub AddUp(label As String, ParamArray values() As Integer)
    Dim total As Integer
    For Each v In values
        total += v
    Next
    Print label & ": " & total
End Sub
AddUp "sum", 4, 5, 6
```
```output
sum: 15
```

## WB2129 {#wb-2129}

{{diagnostic WB2129}}

#### Cause
A `For Each` loop walks an array, or a collection that has a `Count` property and a default `Item` property. `{type}`
is the type of the value after `In`. A `String` has neither, so `For Each` cannot walk its characters. A `Set` has a
`Count` but no way to read an item by its position, so `For Each` cannot walk it either. Chapter [[collections]]
describes the collections.

```basic error=WB2129
Dim word As String = "abc"
For Each ch In word
    Print ch
Next
```

#### Fix
Walk a `List`, which holds its items in the order in which they were added:

```basic
Dim tags As New List(Of String)
tags.Add("red")
tags.Add("green")
For Each tag In tags
    Print tag
Next
```
```output
red
green
```

## WB2130 {#wb-2130}

{{diagnostic WB2130}}

#### Cause
The compiler cannot give an array literal, such as `{1, 2, 3}`, an element type when it has no items, or when its items
have different types. An empty literal `{}` has no items to take a type from. A literal such as `{1, "two"}` has a
number and a `String`, and no single type fits both. Give the array a type with `As` in the declaration, as in
`Dim words() As String = {}`, or give the items one type.

```basic error=WB2130
Dim mixed = {1, "two"}
Print "count: " & UBound(mixed)
```

#### Fix
Give all the items one type:

```basic
Dim words = {"one", "two"}
Print "second: " & words(1)
```
```output
second: two
```

## WB2131 {#wb-2131}

{{diagnostic WB2131}}

#### Cause
The operator `Is` compares two references, which are objects of classes and interfaces, or `Nothing`. `{op}` is the
operator, which is `Is`, `IsNot` or `TypeOf`, and `{type}` is the type of the operand that is not a reference. A number,
a `String`, a Boolean or a `TYPE` value is not an object, so `Is` cannot compare it. Compare such values with `=`.
Chapter [[classes]] describes objects and their references.

```basic error=WB2131
Dim count As Integer = 3
If count Is Nothing Then Print "none"
```

#### Fix
Compare an object with `Nothing`:

```basic
Class Token
End Class
Dim tok As New Token()
If tok Is Nothing Then
    Print "no token"
Else
    Print "has token"
End If
```
```output
has token
```

## WB2132 {#wb-2132}

{{diagnostic WB2132}}

#### Cause
A cast cannot convert the operand to the target type. `{cast}` is the name of the cast, `CType`, `DirectCast` or
`TryCast`. `{from}` is the type of the operand, and `{to}` is the target type. `CType` converts between numbers,
Booleans, enums and classes, but it does not read a number from text. The reading of text is the job of [[Val]], which
gives the number that the text starts with. Chapter [[enums-operators]] describes `CType`.

```basic error=WB2132
Dim text As String = "42"
Print CType(text, Integer)
```

#### Fix
Read the number from the text with `Val`:

```basic
Dim text As String = "42"
Print "value: " & (Val(text) + 1)
```
```output
value: 43
```

## WB2201 {#wb-2201}

{{diagnostic WB2201}}

#### Cause
A class inherits from itself, so it has no base class to start from. `{name}` is the class. The same check also finds a
longer loop, such as class `A` inheriting from `B` while `B` inherits from `A`. The compiler reports one loop once, at the
`Inherits` line of one of its classes, and it stops the loop there.

```basic error=WB2201
Class Robot
    Inherits Robot
End Class
```

#### Fix
Inherit from a different class. The base class must be declared as its own class:

```basic
Class Machine
    Public Name As String
End Class
Class Robot
    Inherits Machine
End Class
Dim r As New Robot()
r.Name = "R2"
Print "robot: " & r.Name
```
```output
robot: R2
```

## WB2202 {#wb-2202}

{{diagnostic WB2202}}

#### Cause
An `Inherits` line names something that is not a class. `{name}` is that name. A `TYPE`, an enum, an interface or a
procedure are examples. A class can inherit from a class only, and an interface is taken with `Implements`. The same
message comes from `New` applied to a name that is not a class. Chapter [[inheritance]] describes `Inherits`.

```basic error=WB2202
Type Pt
    X As Integer
End Type
Class Dot
    Inherits Pt
End Class
```

#### Fix
Declare the base as a class:

```basic
Class Point
    Public X As Integer
End Class
Class Dot
    Inherits Point
    Public Label As String
End Class
Dim d As New Dot()
d.X = 4
d.Label = "dot"
Print d.Label & " at " & d.X
```
```output
dot at 4
```

## WB2203 {#wb-2203}

{{diagnostic WB2203}}

#### Cause
An `Implements` line names something that is not an interface. `{name}` is that name. `Implements` takes interfaces only,
and a class is not one, however many members it has. Use `Inherits` to build on a class. Chapter [[interfaces]]
describes interfaces.

```basic error=WB2203
Class Animal
End Class
Class Dog
    Implements Animal
End Class
```

#### Fix
Declare the contract as an interface, and implement it:

```basic
Interface ISpeak
    Function Speak() As String
End Interface
Class Dog
    Implements ISpeak
    Function Speak() As String
        Return "woof"
    End Function
End Class
Dim pet As ISpeak = New Dog()
Print pet.Speak()
```
```output
woof
```

## WB2204 {#wb-2204}

{{diagnostic WB2204}}

#### Cause
A class inherits from a class that is declared `NotInheritable`. `{name}` is the derived class and `{base}` is the base
class. A `NotInheritable` class is final, so no class can extend it. Chapter [[inheritance]] describes the modifiers of
inheritance.

```basic error=WB2204
NotInheritable Class Vault
End Class

Class SafeVault
    Inherits Vault
End Class
```

#### Fix
Remove `NotInheritable` from the base class, and inherit from it:

```basic
Class Vault
End Class
Class SafeVault
    Inherits Vault
    Public Function Status() As String
        Return "locked"
    End Function
End Class
Dim safe As New SafeVault()
Print safe.Status()
```
```output
locked
```

## WB2205 {#wb-2205}

{{diagnostic WB2205}}

#### Cause
`New` is used on a `MustInherit` class. `{name}` is that class. A `MustInherit` class is a pattern for the classes that
inherit from it, and it cannot have objects of its own. Its `MustOverride` members have no code, so a new object would
be incomplete. Create an object of a derived class instead. Chapter [[inheritance]] describes `MustInherit`.

```basic error=WB2205
MustInherit Class Shape
    Public Name As String
End Class
Dim s As New Shape()
Print s.Name
```

#### Fix
Create an object of a class that inherits from `Shape`:

```basic
MustInherit Class Shape
    Public Name As String
End Class
Class Square
    Inherits Shape
End Class
Dim s As New Square()
s.Name = "square"
Print s.Name
```
```output
square
```

## WB2206 {#wb-2206}

{{diagnostic WB2206}}

#### Cause
A class does not provide a member that an interface or a base class requires. `{name}` is the class, `{member}` is the
missing member, and `{owner}` is the interface or the base class that declares it. The check looks for a `Public`
member with the same name and parameters, so a `Private` method with the same name does not count. Chapter
[[interfaces]] describes the members of an interface.

```basic error=WB2206
Interface IPriced
    Function Price() As Integer
    Function Label() As String
End Interface

Class Book
    Implements IPriced
    Function Price() As Integer
        Return 12
    End Function
End Class
```

#### Fix
Add the missing member, with the same parameters and return type as the interface:

```basic
Interface IPriced
    Function Price() As Integer
    Function Label() As String
End Interface

Class Book
    Implements IPriced
    Function Price() As Integer
        Return 12
    End Function
    Function Label() As String
        Return "novel"
    End Function
End Class

Dim item As IPriced = New Book()
Print item.Label() & ": " & item.Price()
```
```output
novel: 12
```

## WB2207 {#wb-2207}

{{diagnostic WB2207}}

#### Cause
A member is marked `Overrides`, but no base class has an `Overridable` member, or a `MustOverride` member, with the same
name and parameters. `{name}` is the member. The keyword `Overrides` promises that the member replaces a member of the
base class, and that promise cannot be kept here. Mark the base member `Overridable`, or remove `Overrides`.

```basic error=WB2207
Class Animal
    Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Overrides Function Noise() As String
        Return "meow"
    End Function
End Class
```

#### Fix
Mark the base member `Overridable`, so that the derived class may replace it:

```basic
Class Animal
    Overridable Sub Speak()
        Print "..."
    End Sub
End Class
Class Cat
    Inherits Animal
    Overrides Sub Speak()
        Print "meow"
    End Sub
End Class
Dim pet As New Cat()
pet.Speak()
```
```output
meow
```

## WB2208 {#wb-2208}

{{diagnostic WB2208}}

#### Cause
A method in a derived class has the name and parameters of an `Overridable` method of its base class, but it does not say
`Overrides`. Without the keyword the method would hide the base method, and the compiler asks for the keyword so that
the replacement is intended. `{name}` is the member, and `{base}` is the base class. Chapter [[inheritance]] describes
overriding.

```basic error=WB2208
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Function Noise() As String
        Return "meow"
    End Function
End Class
```

#### Fix
Write `Overrides` in front of the method:

```basic
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Overrides Function Noise() As String
        Return "meow"
    End Function
End Class

Dim pet As New Cat()
Print pet.Noise()
```
```output
meow
```

## WB2209 {#wb-2209}

{{diagnostic WB2209}}

#### Cause
An instance member is used where no object exists to hold it. `{name}` is the member. Three cases give this code: an
instance member is reached through the class name, as in `Ticket.Label()`; `Me` is used in a `Shared` member; and
`MyBase` is used outside an instance member of a derived class. Create an object with `New` first, and then use its
members. Chapter [[classes]] describes instance and `Shared` members.

```basic error=WB2209
Class Ticket
    Public Number As Integer
    Function Label() As String
        Return "T" & Number
    End Function
End Class

Print Ticket.Label()
```

#### Fix
Create an object, and call the method through it:

```basic
Class Ticket
    Public Number As Integer
    Function Label() As String
        Return "T" & Number
    End Function
End Class

Dim t As New Ticket()
t.Number = 7
Print t.Label()
```
```output
T7
```

## WB2210 {#wb-2210}

{{diagnostic WB2210}}

#### Cause
`MyBase.New` calls the constructor of the base class. It must be the first statement of a constructor, so that the base
class is built before the derived class runs any code. The same message comes from `MyBase.New` in a procedure that is
not a constructor. Chapter [[inheritance]] describes constructors.

```basic error=WB2210
Class Animal
    Sub New(name As String)
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        Print "starting"
        MyBase.New("rex")
    End Sub
End Class
```

#### Fix
Call `MyBase.New` first, and then do the rest of the work:

```basic
Class Animal
    Sub New(name As String)
        Print "animal " & name
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        MyBase.New("rex")
        Print "dog created"
    End Sub
    Function Speak() As String
        Return "woof"
    End Function
End Class

Dim d As New Dog()
Print d.Speak()
```
```output
animal rex
dog created
woof
```

## WB2211 {#wb-2211}

{{diagnostic WB2211}}

#### Cause
A derived class has a constructor that does not call `MyBase.New` with arguments, or it has no constructor at all, and
the base class has no constructor without parameters. The compiler must know which base constructor runs first, and it
cannot choose one by itself. `{base}` is the base class. A derived class without any constructor gets this error too,
when its base class has only constructors with parameters.

```basic error=WB2211
Class Animal
    Sub New(name As String)
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        Print "dog"
    End Sub
End Class
```

#### Fix
Call the base constructor with its argument as the first statement:

```basic
Class Animal
    Sub New(name As String)
        Print "animal " & name
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        MyBase.New("rex")
        Print "dog created"
    End Sub
    Function Speak() As String
        Return "woof"
    End Function
End Class

Dim d As New Dog()
Print d.Speak()
```
```output
animal rex
dog created
woof
```

## WB2212 {#wb-2212}

{{diagnostic WB2212}}

#### Cause
An `Operator` must take at least one parameter of the type that declares it, which is a class or a `TYPE`. `{op}` is the
operator symbol and `{type}` is the declaring type. An operator for two `Integer` values would change the arithmetic of
every program, so the compiler refuses it inside a class. Chapter [[enums-operators]] describes operators.

```basic error=WB2212
Class Money
    Public Cents As Integer
    Public Operator +(a As Integer, b As Integer) As Integer
        Return a + b
    End Operator
End Class
```

#### Fix
Take the declaring type as a parameter, and return an object of that type:

```basic
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator +(a As Money, b As Money) As Money
        Return New Money(a.Cents + b.Cents)
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class

Dim wallet As New Money(250)
Dim coin As New Money(75)
Dim total As Money = wallet + coin
Print "total " & total.Show()
```
```output
total $325
```

## WB2213 {#wb-2213}

{{diagnostic WB2213}}

#### Cause
An operator has the wrong number of parameters. `{op}` is the operator, and `{expected}` is the number it needs. A binary
operator such as `*` takes two parameters. The operators `+` and `-` take one parameter when they are unary, and two
when they are binary. The operator `Not` takes one parameter. Chapter [[enums-operators]] describes the forms.

```basic error=WB2213
Class Money
    Public Cents As Integer
    Public Operator *(a As Money) As Money
        Return a
    End Operator
End Class
```

#### Fix
Give the binary operator its two parameters, a `Money` and a number:

```basic
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator *(a As Money, k As Integer) As Money
        Return New Money(a.Cents * k)
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class

Dim price As New Money(25)
Dim triple As Money = price * 3
Print "three: " & triple.Show()
```
```output
three: $75
```

## WB2214 {#wb-2214}

{{diagnostic WB2214}}

#### Cause
A modifier is written on a member that does not allow it. `{modifier}` is the modifier, and `{what}` names the kind of
member. Examples are `Overridable` on a member of a `TYPE`, which cannot inherit, `Shared` on a constructor, and
`ReadOnly` on a method. Other cases are `MustOverride` in a class that is not `MustInherit`, and `Default` on a property
without parameters. Chapter [[classes]] lists the modifiers and where each one may stand.

```basic error=WB2214
Type Vec
    X As Double
    Overridable Function Doubled() As Double
        Return X * 2
    End Function
End Type
```

#### Fix
Remove the modifier. A `TYPE` has no inheritance, so the member needs no `Overridable`:

```basic
Type Vec
    X As Double
    Function Doubled() As Double
        Return X * 2
    End Function
End Type
Dim v As Vec
v.X = 4
Print "doubled: " & v.Doubled()
```
```output
doubled: 8
```

## WB2215 {#wb-2215}

{{diagnostic WB2215}}

#### Cause
An enum member has a value that is not an `Integer` constant. `{name}` is the member. A value such as `1.5` or `"g"` is
not accepted. A member without a value takes the value of the member before it plus 1, and the first member is 0 if it
has no value. Chapter [[enums-operators]] describes enums.

```basic error=WB2215
Enum Grade
    Low = 1.5
    High
End Enum
```

#### Fix
Give the member a whole number:

```basic
Enum Grade
    Low = 1
    High
End Enum
Print "high: " & CInt(Grade.High)
```
```output
high: 2
```

## WB2216 {#wb-2216}

{{diagnostic WB2216}}

#### Cause
A property with a `Set` accessor needs a `Get` accessor as well, because the property must be readable. `{name}` is the
property. The same message comes from an auto-property, which has no accessors of its own, when it is given parameters.
Chapter [[classes]] describes properties.

```basic error=WB2216
Class Counter
    Private count As Integer
    Property Size As Integer
        Set(value As Integer)
            count = value
        End Set
    End Property
End Class
```

#### Fix
Add the `Get` accessor that returns the value:

```basic
Class Counter
    Private count As Integer
    Property Size As Integer
        Get
            Return count
        End Get
        Set(value As Integer)
            count = value
        End Set
    End Property
End Class
Dim c As New Counter()
c.Size = 5
Print "size: " & c.Size
```
```output
size: 5
```

## WB2217 {#wb-2217}

{{diagnostic WB2217}}

#### Cause
A lambda parameter has no `As` type, and the lambda has no target that gives one. `{name}` is the parameter. A lambda takes
the types of its parameters from an `As` on the parameter or from the function type that the lambda is assigned to. When
neither gives a type, the compiler cannot infer it. Chapter [[lambdas]] describes lambdas and their targets.

```basic error=WB2217
Dim twice = Function(n) n * 2
```

#### Fix
Declare the variable with a function type, and let the lambda take its parameter type from it:

```basic
Dim twice As Function(Integer) As Integer = Function(n) n * 2
Print "double: " & twice(21)
```
```output
double: 42
```

## WB2218 {#wb-2218}

{{diagnostic WB2218}}

#### Cause
A lambda uses a parameter that its procedure receives `ByRef`. `{name}` is the parameter. A `ByRef` parameter refers to the
caller's variable, and the lambda may run after the procedure has returned. The reference would then be gone, so the
compiler does not let a lambda capture it. Chapter [[lambdas]] describes captured values.

```basic error=WB2218
Sub Count(ByRef total As Integer)
    Dim bump As Sub() = Sub() total += 1
    bump()
End Sub

Dim n As Integer
Count(n)
```

#### Fix
Copy the value into a local variable, let the lambda change the copy, and store the result back:

```basic
Sub Count(ByRef total As Integer)
    Dim current As Integer = total
    Dim bump As Sub() = Sub() current += 1
    bump()
    total = current
End Sub

Dim n As Integer
Count(n)
Print "n: " & n
```
```output
n: 1
```

## WB2219 {#wb-2219}

{{diagnostic WB2219}}

#### Cause
A generic class or a generic type is used with a different number of type arguments from the number it declares.
`{name}` is the name, `{expected}` is the number of type arguments it needs, and `{got}` is the number that the program
gives. A generic class named without any arguments has `{got}` set to 0, because a class template is not a type. A type
that is not generic, given type arguments, gets an `{expected}` of 0. Chapter [[generics]] describes generic classes.

```basic error=WB2219
Class Box(Of T)
    Public Content As T
End Class

Dim b As Box
```

#### Fix
Give the class its type argument:

```basic
Class Box(Of T)
    Public Content As T
End Class

Dim b As New Box(Of Integer)
b.Content = 42
Print "box: " & b.Content
```
```output
box: 42
```

## WB2220 {#wb-2220}

{{diagnostic WB2220}}

#### Cause
The compiler cannot work out a type argument of a generic procedure from the arguments of a call. `{name}` is the type
parameter and `{proc}` is the procedure. A type parameter is found from a parameter whose type uses it, such as `T` or
`Box(Of T)`. If no argument gives a candidate, the type argument must be written after the name. Chapter [[generics]]
describes the inference rules.

```basic error=WB2220
Class Box(Of T)
    Public Content As T
    Sub New(v As T)
        Content = v
    End Sub
End Class

Function Describe(Of T)(b As Box(Of T)) As String
    Return "box holds " & b.Content
End Function

Dim tag As New Box(Of String)("open")
Print Describe(tag)
```

#### Fix
Write the type argument after the name of the procedure:

```basic
Class Box(Of T)
    Public Content As T
    Sub New(v As T)
        Content = v
    End Sub
End Class

Function Describe(Of T)(b As Box(Of T)) As String
    Return "box holds " & b.Content
End Function

Dim tag As New Box(Of String)("open")
Print Describe(Of String)(tag)
```
```output
box holds open
```

## WB2221 {#wb-2221}

{{diagnostic WB2221}}

#### Cause
`MyBase` calls a member of the base class that is declared `MustOverride`. `{name}` is the member. A `MustOverride` member
has no body, so there is no code for `MyBase` to call. The derived class must write its own code for the member.
Chapter [[inheritance]] describes `MustOverride`.

```basic error=WB2221
MustInherit Class Shape
    MustOverride Function Area() As Double
End Class

Class Square
    Inherits Shape
    Public Side As Double = 3
    Public Overrides Function Area() As Double
        Return MyBase.Area() * 2
    End Function
End Class
```

#### Fix
Compute the area from the fields of the derived class, without `MyBase`:

```basic
MustInherit Class Shape
    MustOverride Function Area() As Double
End Class

Class Square
    Inherits Shape
    Public Side As Double = 3
    Public Overrides Function Area() As Double
        Return Side * Side
    End Function
End Class

Dim s As New Square()
Print "area: " & s.Area()
```
```output
area: 9
```

## WB2301 {#wb-2301}

{{diagnostic WB2301}}

#### Cause
A generic class or function is checked once for each list of type arguments that the program uses. Each of these
instances is checked with the real types. When an instance has an error that appears only with those types, the
compiler reports it as WB2301 at the place where the generic was used, and the message names the instance.

The placeholders mean:

- `{instance}` is the name of the instance, such as `Half(Of String)`.
- `{message}` is the message that the same error gives in an ordinary procedure that uses those types.

The next program calls a generic function with a `String`. The division is legal for an `Integer`, but a `String` has
no `\` operator:

```basic error=WB2301
Function Half(Of T)(v As T) As T
    Return v \ 2
End Function

Print "half: " & Half("ten")
```

#### Fix
Call the function with a type that supports the operation, or change the body so that it works for every type that
you use. Here the function gets a number:

```basic
Function Half(Of T)(v As T) As T
    Return v \ 2
End Function

Print "half: " & Half(20)
```
```output
half: 10
```

The rules of generic procedures are in chapter [[generics]].

## WB2401 {#wb-2401}

{{diagnostic WB2401}}

#### Cause
A `Throw` statement with a value, and a `Catch` clause with a type, must name an exception. An exception is an object
of the class `Exception` or of a class that inherits from it. The compiler reports WB2401 when the type does not
inherit from `Exception`. The placeholder `{name}` is the type that the program used.

A class that is not declared with `Inherits Exception` is an ordinary class. The next program throws an object of
such a class:

```basic error=WB2401
Class Oops
    Public Note As String
End Class

Throw New Oops()
```

#### Fix
Make the class an exception. Write `Inherits Exception` in the class, and call `MyBase.New` with the message in its
`Sub New`. Then the `Throw` statement and the `Catch` clause accept the class:

```basic
Class Oops
    Inherits Exception
    Sub New(text As String)
        MyBase.New(text)
    End Sub
End Class

Try
    Throw New Oops("the note")
Catch e As Oops
    Print "caught: " & e.Message
End Try
```
```output
caught: the note
```

The chapter [[exceptions]] describes your own exception classes.

## WB2402 {#wb-2402}

{{diagnostic WB2402}}

#### Cause
A `Throw` with no expression rethrows the exception that a `Catch` clause is handling. It is allowed only inside a
`Catch` block of the same procedure. Outside one, nothing is there to rethrow, and the compiler reports WB2402. A
`Catch` block of an outer procedure does not count either.

```basic error=WB2402
Print "start"
Throw
```

#### Fix
Throw an exception with a value. A `Throw` with `New` creates the exception, and a `Catch` clause receives it:

```basic
Try
    Print "start"
    Throw New Exception("stopped")
Catch e As Exception
    Print "caught: " & e.Message
End Try
```
```output
start
caught: stopped
```

A bare `Throw` is useful inside a `Catch` block when that block should pass the exception on to an outer handler, as
chapter [[exceptions]] shows.

## WB2403 {#wb-2403}

{{diagnostic WB2403}}

#### Cause
A `GoTo` statement may jump only inside one part of a `Try` statement. The parts are the `Try` block, each `Catch`
block, the `Finally` block and the code outside the `Try` statement. The compiler reports WB2403 when the label stands
in another part than the `GoTo`. The jump then goes into a `Try` part from outside it, out of a `Try` part, or from one
`Catch` block to another part.

The check runs only in a program that has a `Try` statement or a `Throw` statement in code that you wrote. A program
without them accepts the same jump. The next program jumps from outside the `Try` block to a label inside it:

```basic error=WB2403
Dim n As Integer
If n = 0 Then GoTo Inside
Try
Inside:
    n += 1
    Print "pass " & n
Catch e As Exception
    Print "caught"
End Try
```

#### Fix
Place the label outside the `Try` statement, and jump to it from the same part of the program. A `GoTo` may also stay
within one `Try` block, but a loop or an `Exit` is usually clearer. Here the label is before the `Try` statement, and
the jump goes backward until `n` reaches 3:

```basic
Dim n As Integer
' The label stands outside the Try block, so the jump stays in one part
Start:
n += 1
If n < 3 Then GoTo Start
Try
    Print "pass " & n
Catch e As Exception
    Print "caught"
End Try
```
```output
pass 3
```

The rules of jumps are in chapter [[control-flow]], and the entry for [[GoTo]] describes the statement.

## WB2404 {#wb-2404}

{{diagnostic WB2404}}

#### Cause
A `Finally` block runs on every way out of its `Try` statement, so it may not leave the procedure or the loop that
contains it. The compiler reports WB2404 for each statement of the `Finally` block that would leave it. The placeholder
`{stmt}` names that statement:

- `Return` is reported as `Return`.
- `Exit` and `Continue` are reported with the kind of block that they name, such as `Exit For`, `Exit Try`,
  `Exit Sub` or `Continue Do`.

An `Exit` or a `Continue` that names a loop which starts inside the `Finally` block is allowed, because it does not
leave the block. The next function returns a value from its `Finally` block:

```basic error=WB2404
Function Value() As Integer
    Try
        Return 1
    Finally
        Return 2
    End Try
End Function
```

#### Fix
Move the clean-up out of the `Finally` block, and keep the value in a variable that you return after `End Try`. The
`Finally` block then only does the clean-up:

```basic
Function Value() As Integer
    Dim answer As Integer
    Try
        answer = 1
    Finally
        Print "cleanup"
    End Try
    Return answer
End Function

Print Value()
```
```output
cleanup
 1
```

The `Print` statement shows the number with a space in front, as every number that you print directly does.

## WB3001 {#wb-3001}

{{diagnostic WB3001}}

#### Cause
This is a warning. The program still compiles and runs, but the variable does nothing. The compiler reports WB3001 for a
variable that is declared and that no statement reads or assigns. The placeholder `{name}` is the name of the variable,
as it was declared. Variables of an imported module that are declared `Public` are exempt, because other modules may
use them.

A variable that the program assigns but never reads does not get this warning, because an assignment counts as a use.
The next program declares `unused` and never touches it:

```basic error=WB3001
Dim unused As Integer
Dim total As Integer
total = 5
Print total
```

#### Fix
Delete the declaration of the variable that the program does not need. The variable `total` stays:

```basic
Dim total As Integer
total = 5
Print total
```
```output
 5
```

If the variable is meant for later, use it, or remove it until it is needed.

## WB3002 {#wb-3002}

{{diagnostic WB3002}}

#### Cause
This is a warning. The statement can never run, so the compiler reports it. A statement that follows `End`, `GoTo`,
`Exit`, `Continue`, `Return` or `Throw` cannot run until the next label. The compiler reports the first statement that
does run in each such stretch, and only once. The checker ignores statements that do not run code, such as `Const`,
`Option` and `DATA` lines, and the declarations of procedures, classes and types.

The next program has a statement after `End`:

```basic error=WB3002
Print "start"
End
Print "never printed"
```

#### Fix
Delete the statement, or move it in front of the `End` statement if the program should run it:

```basic
Print "start"
Print "finished"
End
```
```output
start
finished
```

The rules of unreachable code are in chapter [[control-flow]].

## WB3003 {#wb-3003}

{{diagnostic WB3003}}

#### Cause
This is a warning. The program still compiles and runs. The compiler reports WB3003 when the body of a `Function` never gives it a value. The placeholder
`{name}` is the name of the function.

The check is less strict than the message suggests. It warns only when the body does not set the result anywhere, which
means that no `Return` with a value and no assignment to the function name appear in the body. A body that does return a
value on some paths and not on others gets no warning from this check. A body whose last statement is `End`, `GoTo` or
`Throw` is also exempt.

The next function prints a value but does not return it:

```basic error=WB3003
Function Half(n As Integer) As Integer
    Print n \ 2
End Function

Print Half(10)
```

#### Fix
Return the value with `Return`:

```basic
Function Half(n As Integer) As Integer
    Return n \ 2
End Function

Print Half(10)
```
```output
 5
```

The chapter [[procedures]] describes the result of a `Function`.

## WB3101 {#wb-3101}

{{diagnostic WB3101}}

#### Cause
This is a warning. The program still compiles and runs. The compiler reports WB3101 when a number with a fraction goes
into a whole-number variable without a conversion function. The placeholders `{from}` and `{to}` are the two types, such
as `Double` and `Integer`. The conversion rounds to the nearest whole number, and a fraction of exactly one half goes to
the even neighbor, so 2.5 becomes 2 and 3.5 becomes 4. The warning applies to a value in a variable and to a constant
with a fraction, such as `2.5`.

The next program stores a `Double` in an `Integer`. The rounding is not what the program states, so the compiler warns:

```basic error=WB3101
Dim price As Double = 19.5
Dim cents As Integer
cents = price
Print cents
```

#### Fix
Write the conversion in the program with `CInt`, which says that you want the rounding. The warning goes away, and
the program prints the same value:

```basic
Dim price As Double = 19.5
Dim cents As Integer
cents = CInt(price)
Print cents
```
```output
 20
```

Use [[CLng]] when the variable is a `Long`. The conversion functions are described in chapter [[math]].

## WB3204 {#wb-3204}

{{diagnostic WB3204}}

#### Cause
This is a warning. The program still compiles, but the result may differ from QBasic. A parameter declared `ByRef`
receives a copy of the variable when the call starts, and the copy goes back when the procedure ends. The compiler
reports WB3204 in two cases, and the placeholders name the variable `{name}` and the procedure `{proc}` that is called:

- A plain variable is passed `ByRef` twice in one call, as in `P g, g`. The second argument is reported.
- A module-level variable is passed `ByRef` to a procedure, and the body of that procedure uses the same variable. The
  call is reported.

The next program passes the global `total` to `AddTo`, and `AddTo` reads and writes the same `total` in its body:

```basic error=WB3204
Dim total As Integer
Sub AddTo(ByRef amount As Integer)
    total = total + amount
End Sub
total = 5
AddTo total
Print total
```

#### Fix
Give the procedure the value that it needs, and return the new value from a `Function`. The function below reads the
module-level `total` but does not receive it as a `ByRef` argument:

```basic
Dim total As Integer
Function Plus(amount As Integer) As Integer
    Return total + amount
End Function

total = 5
total = Plus(10)
Print total
```
```output
 15
```

The rules of `ByRef` and `ByVal` parameters are in chapter [[procedures]].

## WB4001 {#wb-4001}

{{diagnostic WB4001}}

#### Cause
The program uses a feature that this version of WasBas does not support. The placeholder `{feature}` names the feature.
The parser reports the unsupported statements and declarations, such as `GoSub`, `On … GoTo`, `AddressOf`, `Handles`,
`With`, `Structure`, `Module`, `Namespace`, `Event` and `WithEvents`. The checker reports other features,
such as an assignment to a whole fixed-size array (`Array assignment`), a type suffix that the language does not take
(`Type suffix '%'`), and the QB dialect (`QB dialect`), which the `dialect` field of `wasbas.json` or a `'$DIALECT` line
selects. The compiler then skips the rest of the statement.

The next program uses `GoSub`:

```basic error=WB4001
Sub Greet()
    Print "hello"
End Sub
GoSub Greet
```

#### Fix
Use a `Sub` and call it with its name and parentheses. The unsupported statements have replacements in the language:
`Select Case` for a choice among several values, and a `Sub` for the code that `GoSub` would have called:

```basic
Sub Greet()
    Print "hello"
End Sub
Greet()
```
```output
hello
```

The list of unsupported features is in chapter [[structure]], and chapter [[control-flow]] shows the replacements for
`GoSub` and `On`.

## WB4002 {#wb-4002}

{{diagnostic WB4002}}

#### Cause
Two or more modules import each other, directly or through other modules, so that no order exists in which they can be
loaded. The placeholder `{cycle}` is the chain of module names, joined with arrows, from the first module of the loop
back to itself. The compiler reports the cycle at the `Import` statement that closes it.

The next project has a cycle. `main.bas` imports `alpha.bas`, which imports `beta.bas`, which imports `alpha.bas`
again:

```basic error=WB4002 project="cycle" file="main.bas"
Import Alpha
Print "never reached"
```
```basic project="cycle" file="alpha.bas"
Import Beta
Public Sub Ping()
    Print "ping"
End Sub
```
```basic project="cycle" file="beta.bas"
Import Alpha
Public Sub Pong()
    Print "pong"
End Sub
```

#### Fix
Move the declarations that both modules need into a third module, and let both modules import that one. The imports then
form a line instead of a loop. In the next project `alpha.bas` and `beta.bas` import `helpers.bas`, which imports
nothing:

```basic project="cycle-fixed" file="main.bas"
Import Alpha
Import Beta
Print Alpha.Ping()
Print Beta.Pong()
```
```basic project="cycle-fixed" file="alpha.bas"
Import Helpers
Public Function Ping() As String
    Return Helpers.Shout("ping")
End Function
```
```basic project="cycle-fixed" file="beta.bas"
Import Helpers
Public Function Pong() As String
    Return Helpers.Shout("pong")
End Function
```
```basic project="cycle-fixed" file="helpers.bas"
Public Function Shout(text As String) As String
    Return "<" & text & ">"
End Function
```
```output
<ping>
<pong>
```

The rules of modules are in chapter [[modules]].

## WB4003 {#wb-4003}

{{diagnostic WB4003}}

#### Cause
A module that another file imports may contain only declarations at its top level. The declarations are `Dim`,
`Const`, `Class`, `Sub`, `Function`, `Type`, `Interface` and `Enum`, and `Import` statements. Any other statement, such
as `Print`, has no clear time to run, because the module starts before the entry module does. The compiler reports
WB4003 for each such statement. The placeholder `{module}` is the name of the module that holds the statement.

The entry module, `main.bas`, may contain statements. The next project puts a `Print` into the imported module:

```basic error=WB4003 project="topdecl" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="topdecl" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print "helper loaded"
```

#### Fix
Remove the statement from the imported module, and keep it in the entry module if the program needs it there:

```basic project="topdecl-fixed" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="topdecl-fixed" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
 8
```

## WB5001 {#wb-5001}

{{diagnostic WB5001}}

#### Cause
The blocks of a procedure or the top level are nested more than 256 levels deep. A block is an `If`, a loop, a `Select
Case`, a `Try`, a `Sub` or a `Function`, and each one inside another adds a level. The compiler reports WB5001 at the
first block beyond the limit, and skips the statements inside it.

The placeholder `{limit}` is the limit, 256. No program of a normal size reaches that depth. A program that does reach
it usually has a generated or copied structure, and the fix is to split the code into `Sub` or `Function` procedures,
which start their own nesting. No example is shown, because the example would need 257 nested blocks.

#### Fix
Split the deep part into procedures, and call them from the outer blocks. A procedure may use its own `Select Case` or
loops, and the nesting starts again at the start of each procedure.

## WB5002 {#wb-5002}

{{diagnostic WB5002}}

#### Cause
An expression or a type reference is nested more than 512 levels deep. Nested parentheses are the usual cause. The
placeholder `{limit}` is the limit, 512. The compiler reports WB5002 at the part of the expression that goes beyond the
limit. No example is shown, because the example would need 513 nested levels in one expression.

#### Fix
Split the expression into several statements, each with a `Dim` variable that holds an intermediate result. Each
statement then nests only a few levels.

## WB5003 {#wb-5003}

{{diagnostic WB5003}}

#### Cause
The `.bas` files of a project together are larger than 2 MiB, which is 2097152 bytes. The compiler adds the sizes of
the source text of all `.bas` files, and it does not count `wasbas.json`. The placeholder `{limit}` is the limit, 2097152.
No example is shown, because the example would need more than 2 MiB of source text.

#### Fix
Remove the code that the program no longer uses, and keep large amounts of data in a file that the program reads while
it runs, instead of in the source text.

## WB5004 {#wb-5004}

{{diagnostic WB5004}}

#### Cause
A line of a source file has more than 10000 characters. The compiler counts characters, not bytes, so a line with
accented letters reaches the limit with fewer bytes. The placeholder `{line}` is the number of the long line, counted
from 1, and `{limit}` is the limit, 10000. The compiler reports WB5004 and does not parse the file, so this error comes
before any other error of that file.

No example is shown, because the example would be a line of 10001 characters.

#### Fix
Break the line into several statements. A long text can be built in a `String` variable, one part on each line, with
`&=` for each part.

## WB5005 {#wb-5005}

{{diagnostic WB5005}}

#### Cause
A project has more than 200 `.bas` files. The placeholder `{limit}` is the limit, 200. The file `wasbas.json` does not
count. No example is shown, because the example would need 201 files.

#### Fix
Combine small modules that belong together into one module, and remove the files that the program does not use.

## WB5006 {#wb-5006}

{{diagnostic WB5006}}

#### Cause
The compiler did not finish within its time limit of 5 seconds. The placeholder `{limit}` is the limit in milliseconds.
The compiler reports the time limit as 5000 ms. The compiler stops the check and reports this error in place of the
other diagnostics of the program.

A program that is normal in size finishes well within the limit. No example is shown, because a program that takes
longer than 5 seconds to compile would be too large for the handbook.

#### Fix
Make the program smaller, and remove generic instances and deep nesting that the program does not need. Compile again
when the machine is not busy with other work.

## WB5007 {#wb-5007}

{{diagnostic WB5007}}

#### Cause
The WebAssembly module that the compiler produces is larger than 33554432 bytes, which is 32 MiB. The placeholder
`{limit}` is the limit, 33554432. The check runs after the code is generated, so the program was accepted by the
checker and only its compiled form is too large.

No example is shown, because a program of that size would be far too large for the handbook.

#### Fix
Reduce the size of the program. Remove the procedures that it does not call, and do not copy the same code into many
places. Keep large data in a file, and read it while the program runs.

## WB5008 {#wb-5008}

{{diagnostic WB5008}}

#### Cause
The compiler runs only a few checks at once. The number is half the number of processors of the machine, and at least
one. A check that waits for a free slot gives up when its time limit ends or its request is cancelled, and then it
reports WB5008. The message has no placeholder.

A program cannot cause this error by its own text. It appears when many compile requests run at the same time, such as
several projects compiled together. No example is shown.

#### Fix
Compile the program again, when fewer other compiles are running. If the error keeps coming back, report it with the
program that you were compiling.

## WB5009 {#wb-5009}

{{diagnostic WB5009}}

#### Cause
The compiler creates one class or procedure for each list of type arguments of a generic class or function. These
instances can create other instances. The compiler counts the nesting, and it stops at 16 levels with WB5009. The
placeholder `{limit}` is the limit, 16.

The usual cause is a generic class that creates an instance of itself with a bigger type argument each time, such as
`Nest(Of Box(Of T))` inside `Nest(Of T)`. Each new instance then needs another one, and the chain never ends. The next
program does that:

```basic error=WB5009
Class Box(Of T)
    Public Content As T
End Class

Class Nest(Of T)
    Public Sub Deeper()
        Dim inner As New Nest(Of Box(Of T))()
        inner.Deeper()
    End Sub
End Class

Dim start As New Nest(Of Integer)()
start.Deeper()
```

#### Fix
Give the class a type argument that stays the same in its own body. Here the class creates a `Box` of the same type
as its own parameter:

```basic
Class Box(Of T)
    Public Content As T
End Class

Class Nest(Of T)
    Public Sub Show(value As T)
        Dim inner As New Box(Of T)()
        inner.Content = value
        Print "inner holds " & inner.Content
    End Sub
End Class

Dim start As New Nest(Of Integer)()
start.Show(7)
```
```output
inner holds 7
```

The chapter [[generics]] describes the type arguments of a class.

## WB6002 {#wb-6002}

{{diagnostic WB6002}}

#### Cause
The file `wasbas.json` of a project cannot be used. The placeholder `{detail}` tells why. The compiler reports WB6002 in
three cases:

- The file is not valid JSON. The detail is the message of the JSON reader.
- The file is larger than 65536 bytes (64 KiB). The detail says so.
- The `dialect` field names a dialect that is not known. Only the empty value and `"default"` are accepted. The value `"qb"`
  gives [[WB4001]] instead, because the QB dialect is not supported.

The next manifest selects a dialect that does not exist. The message reads `wasbas.json is invalid: unknown dialect 'vb'`:

```text
{
  "entry": "main.bas",
  "dialect": "vb"
}
```

No runnable example is shown, because the handbook's examples can contain only `.bas` files.

#### Fix
Write valid JSON, with the field names of the manifest. Use `"dialect": "default"`, or leave the field out:

```text
{
  "entry": "main.bas",
  "options": {
    "explicit": true
  }
}
```

## WB6003 {#wb-6003}

{{diagnostic WB6003}}

#### Cause
This is a warning. The program still compiles and runs, but the manifest has a field that WasBas does not know. The
placeholder `{field}` is the name of the field. A field in the `options` object is named `options.` and its name, so
`options.color` is reported as `'options.color'`. The names are compared without regard to upper and lower case, as the
JSON reader does.

The known fields are `entry`, `dialect`, and the `checked` and `explicit` fields of `options`. The next manifest has a
field named `color` that the compiler does not know, and the warning reads `wasbas.json: unknown field 'color'`:

```text
{
  "entry": "main.bas",
  "color": "blue"
}
```

No runnable example is shown, because the handbook's examples can contain only `.bas` files.

#### Fix
Delete the field, or correct its name to one of the known fields. A correct manifest has no warning:

```text
{
  "entry": "main.bas",
  "options": {
    "checked": true
  }
}
```

The fields of `wasbas.json` are described in chapter [[modules]].

## WB6004 {#wb-6004}

{{diagnostic WB6004}}

#### Cause
The compiler cannot find the entry file, which is the file that starts the program. The entry is chosen in this order:
the `entry` field of `wasbas.json`, then `src/main.bas`, then `main.bas`, and then the only `.bas` file of the project. A
project with two or more `.bas` files and no `main.bas` has no entry, and the compiler reports WB6004. The placeholder
`{path}` is the entry file that it looked for, and it is `main.bas` when the project has no entry field.

The handbook cannot show this error as an example, because every example project has a `main.bas` file, and the
IDE always creates one. The error appears in a project that a user builds by hand, without `main.bas`.

#### Fix
Add a `main.bas` file. It starts the program, and it imports the other modules:

```basic project="noentry-fixed" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="noentry-fixed" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
 8
```

## WB6005 {#wb-6005}

{{diagnostic WB6005}}

#### Cause
An `Import` statement names a module, and the project has no file for it. A module named `Missing` belongs in a file
`missing.bas` in the same project. The placeholder `{name}` is the name in the `Import` statement, and `{path}` is the
file that the compiler looked for. The compiler reports WB6005 at the `Import` statement.

The next program imports a module that the project does not have:

```basic error=WB6005 title="A module that does not exist"
' Mistake: there is no file missing.bas in the project
Import Missing
Print "never reached"
```

#### Fix
Create the file with the name of the module, and put the module's declarations in it. The next project has the file
`helper.bas`, and the `Import` statement finds it:

```basic project="missing-fixed" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="missing-fixed" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
 8
```

The chapter [[modules]] describes how the files of a project are found.

## WB9001 {#wb-9001}

{{diagnostic WB9001}}

#### Cause
This is an internal error, and it is a bug in WasBas. The compiler reports WB9001 when one of its own stages fails: the
checker, the lowering to the intermediate form, or a safety check of the formatter. The placeholder
`{detail}` says what failed. When a stage panics, the detail begins with `panic:`, followed by the text of the panic.

A program normally cannot trigger this error. No example is shown, because a correct program does not reach the
failing stage, and an example would have no fix.

If you see this error, report it together with the program that caused it.

#### Fix
Change the program around the statement that the error points to, and compile again. If the error keeps coming back
with the same program, report the bug with the program and the full message.

## WB9002 {#wb-9002}

{{diagnostic WB9002}}

#### Cause
This is an internal error, and it is a bug in WasBas. After one of the passes that transform the intermediate form of the
program, the verifier found that the form is not valid. The placeholder `{pass}` is the name of the pass that ran last,
and `{detail}` is what the verifier found. The compiler stops and reports no program.

A program normally cannot trigger this error. No example is shown, because a correct program does not produce an invalid
intermediate form.

If you see this error, report it together with the program that caused it.

#### Fix
Change the program, and compile again. Report the bug with the program, the pass name and the detail if the error
comes back.

## WB9003 {#wb-9003}

{{diagnostic WB9003}}

#### Cause
This is an internal error, and it is a bug in WasBas. The compiler generates the WebAssembly module from the program,
and then checks the module before it returns it. The placeholder `{detail}` is the message of that check. When the check
fails, the compiler reports WB9003 and returns no module.

A program normally cannot trigger this error. No example is shown, because a correct program produces a valid module.

If you see this error, report it together with the program that caused it.

#### Fix
Change the program, and compile again. Report the bug with the program and the detail if the error comes back.
`````

- [ ] **Step 2: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 3: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 4: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): appendix a, Compile errors" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-25: Appendix B, Runtime errors

**Files:**
- Create: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `appendix` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Appendix B**

File: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`
`````markdown
---
id: runtime-errors
title: Runtime errors
summary: Every runtime error number with its message, the statements and builtins that raise it, a program that causes it, and the fix.
---

A program that compiles can still stop while it runs. When a statement cannot do its work, WasBas stops the program
and reports a *runtime error*: a number and a message, and the line where the error happened. The IDE shows the
report in the console, as `Runtime error 9: Subscript out of range (line 3)`. This appendix lists every runtime error
number by its number. Each entry names the statements and builtins that raise the error, shows a short program that
triggers it, and shows the corrected program.

A runtime error is not the same as a compile error. Compile errors are listed in [[compile-errors]], and the checker
reports them before the program starts. A runtime error depends on the values the program has when it reaches the
statement, so the same line may work with one value and stop with another.

## Stopping and catching

A runtime error stops the program at the statement that raised it. No later statement runs. A `Try` block can catch
most runtime errors, as chapter [[errors]] describes, and then the program goes on in the `Catch` clause. Two numbers
cannot be caught: 7 (Out of memory) and 28 (Out of stack space), when the program raises them directly. Those stop the
program even inside a `Try` block.

Some ends of a run are not runtime errors, and they have no number in this appendix. The console reports them as a stop
reason instead:

| Stop reason | Meaning |
|---|---|
| `input_exhausted` | The program asked for input after the input given to it had run out. See [[rt62]]. |
| `memory_limit` | The program used more memory than the limit allows. Its heap is limited to 256 MB. See [[rt7]]. |
| `time_limit` | The program ran longer than the time it is allowed. |

The table below lists the runtime error numbers in order. Entries 3 and 62 cannot be raised by a program, as their
entries explain.

| Number | Message | Catchable |
|---|---|---|
| [[rt3]] | Return without GoSub | Not raised by a program |
| [[rt4]] | Out of DATA | Yes |
| [[rt5]] | Illegal function call | Yes |
| [[rt6]] | Overflow | Yes |
| [[rt7]] | Out of memory | No |
| [[rt9]] | Subscript out of range | Yes |
| [[rt11]] | Division by zero | Yes |
| [[rt13]] | Type mismatch | Yes |
| [[rt28]] | Out of stack space | No |
| [[rt52]] | Bad file name or number | Yes |
| [[rt53]] | File not found | Yes |
| [[rt62]] | Input past end of file | Not raised by a program |
| [[rt91]] | Object variable not set | Yes |
| [[rt1000]] | Unhandled exception | Yes |

## 3 · Return without GoSub {#rt-3}

{{runtime 3}}

#### Cause
WasBas never raises this error. The `GoSub` statement, which would push a return address, is not supported in this
version. Writing `GoSub` is the compile error [[WB4001]], so no program reaches a `Return` that could fail for lack of a
`GoSub`. The number is listed only so that the message has a name. For a subroutine, write a [[Sub]] or a [[Function]]
and call it by its name.

## 4 · Out of DATA {#rt-4}

{{runtime 4}}

#### Cause
A `Read` statement needs the next item of the `Data` statements, and no items are left. The program read the items in
order, from the first `Data` line to the last, unless a `Restore` statement moved the reading back. Each `Read`
variable takes one item. This error happens when the variable list asks for more items than the `Data` lines hold.

```basic runtime-error=4
Data 10, 20
Dim a As Integer
Dim b As Integer
Dim c As Integer
Read a
Read b
Read c
Print a + b + c
```

#### Fix
Count the items in the `Data` lines, or change the `Read` statements so that they ask for no more. Here the `Data`
line holds the third item:

```basic
Data 10, 20, 30
Dim a As Integer
Dim b As Integer
Dim c As Integer
Read a
Read b
Read c
Print a + b + c
```
```output
 60
```

## 5 · Illegal function call {#rt-5}

{{runtime 5}}

#### Cause
A builtin received an argument that its definition does not allow. The builtins that raise this error are:

- `Sqr`, for an argument below zero or NaN. The square root of a negative number is not a real number.
- `Log`, for an argument of zero or below, or NaN.
- The string builtins, for a start position below 1, a negative count, or a character code above 65535.
- `Screen`, for a size outside 16 to 2048 pixels, and `Color`, for a text colour outside 0 to 15. The width of the text
  screen is 40 or 80 columns, and its height is 25, 43 or 50 rows. Other sizes also raise 5.
- `Sound`, for a frequency or a duration out of range.
- `Dequeue` and `Peek` of a `Queue`, and `Pop` and `Peek` of a `Stack`, when the collection is empty. The prelude
  collections raise 5 in these cases.

`Pow` does not raise this error, and it returns NaN or Inf for the arguments that cannot be computed.

```basic runtime-error=5
Dim r As Double
r = Sqr(-4)
Print r
```

#### Fix
Check the argument before the call, and give the builtin a value it accepts:

```basic
Dim r As Double
r = Sqr(16)
Print r
```
```output
 4
```

## 6 · Overflow {#rt-6}

{{runtime 6}}

#### Cause
A result does not fit in its type. This error happens only under `Option Checked On`. With the default `Option Checked
Off`, an `Integer` or `Long` result that is too large wraps around and no error is reported, as chapter [[types]]
describes. The operations that check the result are:

- `+`, `-`, `*` and unary minus on `Integer` and `Long` values.
- `CInt`, `CLng` and the other conversions to an integer type, when the value is outside the target range. For
  example, `CInt(2147483647.5)` raises 6, since the value rounds to 2147483648, which is above the largest `Integer`.
- Assigning a `Long` to an `Integer`, and changing a floating-point value to an integer.

The message does not name the operation. The error is raised at the statement that overflowed, so the line in the
console is the line of that statement.

```basic runtime-error=6
Option Checked On
Dim n As Integer = 2147483647
n = n + 1
Print n
```

#### Fix
Use a type that holds the result, here `Long`:

```basic
Option Checked On
Dim n As Long = 2147483647
n = n + 1
Print n
```
```output
 2147483648
```

## 7 · Out of memory {#rt-7}

{{runtime 7}}

#### Cause
An array would have more elements than the largest size WasBas allows, which is 16777216 elements, or a string would be
longer than 16777216 characters. The statements and builtins that raise 7 are:

- `Dim` and `ReDim` of an array whose number of elements is above 16777216.
- An array whose total size, for example the product of its dimensions, is above 16777216.
- A string operation whose result is longer than 16777216 characters.
- `LoadImage`, when 1024 images are already loaded.

This error is fatal. It stops the program even inside a `Try` block.

When the program uses too much memory in general, the run does not stop with this error. The heap is limited to 256 MB,
and when the program exceeds it, the run stops with the stop reason `memory_limit`. The console reports the memory
limit, and the number 7 is not reported. A string that doubles by concatenation runs into that limit before it reaches
the length limit, so this entry shows the length limit with an array instead.

```basic runtime-error=7
Dim big() As Integer
ReDim big(0 To 20000000)
Print UBound(big)
```

#### Fix
Give the array a size inside the limit:

```basic
Dim big() As Integer
ReDim big(0 To 1000000)
Print UBound(big)
```
```output
 1000000
```

## 9 · Subscript out of range {#rt-9}

{{runtime 9}}

#### Cause
An index is outside the bounds of an array. The bounds are the lower and the upper bound of the dimension, both
included. The error also happens for these index operations:

- `Item` and `Insert` and `RemoveAt` of a `List`, when the index is not a position in the list.
- `Item` of a `Map`, when the key is not in the map.
- `LBound` and `UBound` with a dimension number that the array does not have.
- `ReDim` with a negative length.

The error happens when the program reads or writes the element. The array keeps its old values.

```basic runtime-error=9
Dim scores(0 To 2) As Integer
scores(3) = 90
Print scores(3)
```

#### Fix
Use an index inside the bounds, here the last element:

```basic
Dim scores(0 To 2) As Integer
scores(2) = 90
Print scores(2)
```
```output
 90
```

## 11 · Division by zero {#rt-11}

{{runtime 11}}

#### Cause
The divisor of an integer division is zero. The integer division operator `\` and the operator `Mod` raise this error.
The division operator `/` does not: it works with `Double` values and gives `Inf` or `NaN` for a zero divisor, as
[[operators]] describes. Division by zero in a constant expression is a compile error, WB2114.

```basic runtime-error=11
Dim z As Integer = 0
Print 10 \ z
```

#### Fix
Test the divisor before the division:

```basic
Dim z As Integer = 0
If z <> 0 Then
    Print 10 \ z
Else
    Print "no zero"
End If
```
```output
no zero
```

## 13 · Type mismatch {#rt-13}

{{runtime 13}}

#### Cause
A value cannot be used as the type that the program asks for. The statements and builtins that raise this error are:

- `Read`, when the next `Data` item is text and the variable is numeric. A numeric item can be read into a `String`
  variable, but the reverse is an error.
- `DirectCast` and `CType`, when the value at run time cannot be converted to the target type.

`Input` never raises this error. Check the text that `Input` reads before you use it as a number.

```basic runtime-error=13
Data 7, "seven", 8
Dim n As Integer
Read n
Read n
Print n
```

#### Fix
Read the text item into a `String` variable, and use only the numeric items as numbers:

```basic
Data 7, "seven", 8
Dim n As Integer
Dim word As String
Read n
Print n
Read word
Print word
```
```output
 7
seven
```

## 28 · Out of stack space {#rt-28}

{{runtime 28}}

#### Cause
The procedure calls are nested deeper than the limit of 10000 calls. Each call that is not finished takes a place on the
stack. A `Sub` or a `Function` that calls itself without an end, or without a base case, makes the stack grow until it
is full. This error is fatal, and it stops the program even inside a `Try` block.

In the browser, a call stack that the JavaScript engine cannot hold is also reported as 28.

```basic runtime-error=28
Function Down(n As Integer) As Integer
    Return Down(n + 1)
End Function

Print Down(1)
```

#### Fix
Give the recursion a base case, a value at which it stops calling itself:

```basic
Function Count(n As Integer) As Integer
    If n = 0 Then Return 0
    Return 1 + Count(n - 1)
End Function

Print Count(100)
```
```output
 100
```

## 52 · Bad file name or number {#rt-52}

{{runtime 52}}

#### Cause
The name of an asset is not allowed. Assets are the images and sounds of the project, and an asset name must begin with
`assets/`, followed by a relative path inside that folder. A name without that prefix, such as `ship.png`, raises 52.
So does a name with a drive letter or a leading slash, and a name that uses `..` to leave the folder. The statements and
builtins that raise it are `LoadImage` and `LoadSound`, and both check the name before they look for the file.

```basic runtime-error=52
Dim pic As Integer
pic = LoadImage("ship.png")
Print "loaded"
```

#### Fix
Put the file in the assets folder of the project, and give its name with the `assets/` prefix. The example needs that
file, so it is not run by the checker.

```basic no-run
Dim pic As Integer
pic = LoadImage("assets/ship.png")
Print "loaded"
```

## 53 · File not found {#rt-53}

{{runtime 53}}

#### Cause
The asset name has the `assets/` prefix, but no file is found under it, or the file cannot be decoded as an image or a
sound. The builtins `LoadImage` and `LoadSound` raise this error. In the headless runner there are no asset files, so
every name with the `assets/` prefix raises 53 there. Check the spelling of the name and the folder of the project.

```basic runtime-error=53
Dim pic As Integer
pic = LoadImage("assets/missing.png")
Print "loaded"
```

#### Fix
Use the name of a file that exists in the assets folder. The example needs that file, so it is not run by the checker.

```basic no-run
Dim pic As Integer
pic = LoadImage("assets/ship.png")
Print "loaded"
```

## 62 · Input past end of file {#rt-62}

{{runtime 62}}

#### Cause
A program cannot raise this error. When the program asks for input and the input supplied to it has run out, the run
stops with the stop reason `input_exhausted`, and the console reports that the input was used up. The number 62 is in
the list of runtime errors so that the message has a name. A `Try` block does not catch it, because the program does not
continue after the stop.

For how the IDE shows the input of a running program, see [[ide]].

## 91 · Object variable not set {#rt-91}

{{runtime 91}}

#### Cause
A member is used through a variable that holds `Nothing`. A variable of a class type holds no object until an object is
created for it, as chapter [[classes]] describes. The error happens when the program uses a member, such as a field, a
property or a method, of such a variable. It also happens when `Throw` is used with `Nothing`.

```basic runtime-error=91
Class Counter
    Public Count As Integer
End Class

Dim c As Counter
Print c.Count
```

#### Fix
Create the object before using it. `Dim c As New Counter` creates the object in the same statement:

```basic
Class Counter
    Public Count As Integer
End Class

Dim c As New Counter
Print c.Count
```
```output
 0
```

## 1000 · Unhandled exception {#rt-1000}

{{runtime 1000}}

#### Cause
A `Throw` statement raised an exception, and no `Catch` clause caught it. The exception is an object of a class such as
`Exception`. The console reports the number 1000 with this message, and the text that the exception was created with is
kept in its `Message` member. A `Catch` clause, bare or with a type, catches the exception. Inside a `Catch` clause,
`Err.Number` gives 1000 for an exception of this kind, and `Err.Description` gives the message. See [[errors]].

```basic runtime-error=1000
Throw New Exception("bad input")
```

#### Fix
Catch the exception and handle it in the `Catch` clause:

```basic
Try
    Throw New Exception("bad input")
Catch ex As Exception
    Print "caught: " & ex.Message
End Try
```
```output
caught: bad input
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors"]}
```
New:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors"]}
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): appendix b, Runtime errors" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-26: Appendix C, Operators and keywords

**Files:**
- Create: `documentation/wasbas-manual/en/appendix/c-operators-keywords.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `appendix` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Appendix C**

File: `documentation/wasbas-manual/en/appendix/c-operators-keywords.md`
`````markdown
---
id: operators-keywords
title: Operators and keywords
summary: The precedence table with associativity, the literal forms, the 80 reserved words, the contextual words, and the words this version does not support.
---

This appendix collects the grammar that the other chapters use one piece at a time. The first part gives the order in
which the operators of an expression run, and the literal forms of numbers. The second part lists every keyword, the
words that only have a meaning in one place, and the words that this version of WasBas reads but does not support.
The operators themselves are described in [[operators]], and the types of their values in [[types]].

## Operator precedence

When an expression has more than one operator, the operator with the higher level runs first. Operators on the same
level run from left to right, since all binary operators are left-associative. Parentheses change the order, and they
are the clearest way to show it.

| Level | Operators | Kind |
| --- | --- | --- |
| 14 | `^` | binary |
| 13 | `-`, `+` | unary |
| 12 | `*`, `/` | binary |
| 11 | `\` | binary |
| 10 | `Mod` | binary |
| 9 | `+`, `-` | binary |
| 8 | `&` | binary |
| 7 | `=`, `<>`, `<`, `<=`, `>`, `>=`, `Is`, `IsNot` | binary |
| 6 | `Not` | unary |
| 5 | `And`, `AndAlso` | binary |
| 4 | `Or`, `OrElse` | binary |
| 3 | `Xor` | binary |
| 2 | `Eqv` | binary |
| 1 | `Imp` | binary |

Three rows behave in a way that is easy to miss:

- The unary minus binds less tightly than `^`, so `-2 ^ 2` is `-(2 ^ 2)`, which is -4.
- The operand of `Not` is read at the level of the comparisons, so `Not 1 = 2` is `Not (1 = 2)`.
- `^` is left-associative, so `2 ^ 3 ^ 2` is `(2 ^ 3) ^ 2`, which is 64. Many texts on mathematics read it the other way,
  so add parentheses when you mean `2 ^ (3 ^ 2)`.

The `&` operator has a lower level than `+` and `*`, so `"x" & 2 * 3` joins `"x"` with the product 6.

```basic
Print 2 + 3 * 4
Print -2 ^ 2
Print 2 ^ 3 ^ 2
Print Not 1 = 2
Print "x" & 2 * 3
```
```output
 14
-4
 64
True
x6
```

The compound assignments are `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=`. Each one is the same as the assignment of the
operator's result to the variable. There is no `Mod=`, so write `x = x Mod 3` for that case.

```basic
Dim x As Integer = 10
x += 5
x \= 4
Print x
```
```output
 3
```

## Literals

A literal is a number or a text written directly in the program. The following forms are accepted.

| Form | Example | Value |
| --- | --- | --- |
| Whole number | `42`, `5000000000` | `Integer` if it fits in 32 bits, otherwise `Long` |
| Digit separator | `1_000_000` | An underscore may stand between two digits only |
| Hexadecimal | `&HFF` | 255, with `&H` before the digits |
| Octal | `&O17` | 15, with `&O` before the digits |
| Binary | `&B1010` | 10, with `&B` before the digits |
| Suffix `%` | `7%` | `Integer` |
| Suffix `&` | `7&` | `Long` |
| Suffix `!` | `3.5!` | `Single` |
| Suffix `#` | `7#` | `Double` |
| Exponent | `1E+16`, `1e-6` | `Double`, unless a suffix says otherwise |
| Text | `"Hello"` | `String`. Two quotation marks inside the text stand for one. |

The digits of a hexadecimal, octal or binary literal are read as unsigned bits. So `&HFFFFFFFF` is the `Long` value
4294967295, and not -1.

```basic
Print 1_000_000
Print &HFF
Print &O17
Print &B1010
Print 3.5!
Print 7#
```
```output
 1000000
 255
 15
 10
 3.5
 7
```

## Keywords

A keyword is a word that has a meaning in the language. Keywords are reserved, so a variable, a procedure, a class or a
field cannot have the name of a keyword. Keywords are not case-sensitive: `dim`, `DIM` and `Dim` are the same word, and
the IDE writes each keyword in the spelling of the table below. The table lists all 80 keywords. A keyword that the
language does not support is marked, and its entry in [[compile-errors]] or in [[differences]] explains it.

| Keyword | Used for |
| --- | --- |
| [[And]] | The logical and, or the bitwise and of integers, as a binary operator |
| [[AndAlso]] | The logical and that does not evaluate its right operand when the left one is False |
| [[As]] | Giving a variable, parameter or result a type |
| [[ByRef]] | A parameter that receives the variable itself |
| [[ByVal]] | A parameter that receives a copy of the value |
| [[Call]] | Calling a `Sub` with the statement form |
| [[Case]] | A branch of a `Select Case` statement |
| [[Catch]] | The clause of a `Try` block that receives a runtime error or an exception |
| [[Class]] | Declaring a class |
| [[Const]] | Declaring a named constant |
| [[Continue]] | Going on with the next step of a `For`, `Do` or `While` loop |
| [[CType]] | Converting a value to a type |
| [[Data]] | Listing the values that `Read` takes in order |
| [[Dim]] | Declaring a variable, an array or an object |
| [[DirectCast]] | Converting an object to a class that it already is |
| [[Do]] | A `Do` loop |
| [[Else]] | The branch of an `If` or `Select` statement when no other applies |
| [[ElseIf]] | A further condition of an `If` block |
| [[End]] | Ending a block, as `End If`, `End Sub`, `End Function`, and the statement that stops the program |
| [[Enum]] | Declaring a set of named integer values |
| [[Eqv]] | The logical or bitwise equivalence, as a binary operator |
| [[Erase]] | Clearing an array |
| [[Exit]] | Leaving a `For`, `Do`, `While`, `Sub` or `Function` block |
| [[False]] | The Boolean value False |
| [[Finally]] | The clause of a `Try` block that always runs |
| [[For]] | A counted loop, or a `For Each` loop over the items of a collection |
| [[Function]] | Declaring a procedure that returns a value |
| [[GoSub]] | A subroutine with a return. This version does not support it. |
| [[GoTo]] | A jump to a label |
| [[If]] | A conditional statement or block |
| [[Imp]] | The logical implication, as a binary operator |
| [[Implements]] | Stating that a class provides the members of an interface |
| [[Import]] | Importing a module |
| [[Inherits]] | Stating the base class of a class |
| [[Input]] | Reading values that the user types |
| [[Interface]] | Declaring a set of members that a class must provide |
| [[Is]] | Comparing object references, as a binary operator |
| [[IsNot]] | Comparing object references for inequality, as a binary operator |
| [[Let]] | An assignment with the optional keyword `Let` |
| [[Line]] | Drawing a line on the screen, and the first word of `Line Input` |
| [[LineInput]] | Reading a whole line of text into a string |
| [[Loop]] | The end of a `Do` loop |
| [[Me]] | The object in which the current member runs |
| [[Mod]] | The remainder of an integer division, as a binary operator |
| [[MyBase]] | The base class of the current class, used to call its members |
| [[New]] | Creating an object, or giving a constructor |
| [[Next]] | The end of a `For` loop |
| [[Not]] | The logical not, as a unary operator |
| [[Nothing]] | The value of a variable that holds no object |
| [[On]] | The `On ... GoTo` form of a branch. This version does not support it. |
| [[Operator]] | Declaring an operator for a class |
| [[Option]] | Setting a compile option such as `Option Explicit` |
| [[Optional]] | A parameter that may be left out of a call |
| [[Or]] | The logical or, or the bitwise or of integers, as a binary operator |
| [[OrElse]] | The logical or that does not evaluate its right operand when the left one is True |
| [[Preserve]] | Keeping the values of an array when `ReDim` changes its size |
| [[Print]] | Writing values to the screen |
| [[Property]] | Declaring a property of a class |
| [[Read]] | Reading the next value from the `Data` statements |
| [[ReDim]] | Changing the size of an array |
| [[Restore]] | Moving the `Read` position back to the start of the `Data` statements, or to a label |
| [[Return]] | Ending a `Sub` or `Function`, and giving its result |
| [[Select]] | A `Select Case` statement |
| [[Shared]] | A member that belongs to the class, not to an object |
| [[Static]] | A local variable that keeps its value between calls |
| [[Step]] | The increase of a `For` loop, and the step of a `Line` drawing |
| [[Stop]] | Ending the program normally |
| [[Sub]] | Declaring a procedure that returns no value |
| [[Then]] | The word that begins the statement block of an `If` |
| [[Throw]] | Raising an exception |
| [[To]] | The end value of a `For` loop, and the upper bound of an array dimension |
| [[True]] | The Boolean value True |
| [[Try]] | A block that catches errors and exceptions |
| [[TryCast]] | Converting an object to a class, giving Nothing when it is not that class |
| [[Type]] | Declaring a record with named fields |
| [[TypeOf]] | Testing the class of an object |
| [[Until]] | The condition at the end of a `Loop Until` |
| [[Wend]] | The end of a `While` loop |
| [[While]] | A `While` loop, or the condition of a `Do` loop |
| [[Xor]] | The logical exclusive or, or the bitwise one of integers, as a binary operator |

## Contextual words

Some words are not keywords, so they can be used as names. They have a meaning only in one place:

| Word | Meaning | Where |
| --- | --- | --- |
| `Each` | The word after `For` in a `For Each` loop | `For Each item In items` |
| `Of` | Gives the type arguments of a generic class or procedure | `List(Of Integer)` |
| `Get`, `Set` | The accessors of a property | Inside a `Property` block |
| `Public`, `Private`, `Protected` | Access to a member or a class | Before a declaration in a class |
| `Overridable`, `Overrides`, `MustOverride` | Whether a member can be replaced in a derived class, and the replacement | Before a member |
| `ReadOnly`, `Default` | A property with only a `Get`, and the default member of a class | Before a property or a member |
| `MustInherit`, `NotInheritable` | Whether a class can be a base class | Before `Class` |

Outside the places in the table, these words are ordinary names. The words `Friend`, `Shadows`, `Overloads`, `WriteOnly`
and `NotOverridable` are not supported, and they are listed in the next section.

## Words not supported in this version

WasBas reads the following words so that the program shows a clear message, and then it does not run that part of the
program. Each one gives the compile error WB4001, `is not supported in this version of WasBas`, with the name of the
feature. The words are not keywords, so a variable of the same name is allowed except where a statement starts with the
word.

| Word | Feature |
| --- | --- |
| `AddressOf` | `AddressOf` |
| `Event`, `RaiseEvent`, `WithEvents` | Events |
| `Handles` | `Handles` |
| `Structure` | `Structure` |
| `Module` | `Module` |
| `Namespace` | `Namespace` |
| `With` | `With` |
| `Using` | `Using` |
| `SyncLock` | `SyncLock` |
| `Friend` | `Friend` |
| `Shadows` | `Shadows` |
| `Overloads` | `Overloads` |
| `WriteOnly` | `WriteOnly` |
| `NotOverridable` | `NotOverridable` |

The keywords [[GoSub]] and [[On]] are not supported either, and so is the metacommand `$DIALECT QB`. The error for each
is WB4001. [[differences]] describes the features that differ from QBasic and Visual Basic, and what to write in
their place.

## Names

A name starts with a letter, and then it may contain letters, digits and the underscore. A name of a variable may end
with a type suffix, as chapter [[types]] describes. Names are not case-sensitive, so `Total`, `total` and `TOTAL` are
the same name. A name may not be a keyword from the table above.

```basic
Dim total As Integer = 3
Dim Total2 As Integer = total + 1
Print total2
```
```output
 4
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors"]}
```
New:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors", "appendix/c-operators-keywords"]}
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): appendix c, Operators and keywords" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-27: Appendix D, Keys, colors and screen

**Files:**
- Create: `documentation/wasbas-manual/en/appendix/d-keys-colors.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `appendix` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Appendix D**

File: `documentation/wasbas-manual/en/appendix/d-keys-colors.md`
`````markdown
---
id: keys-colors
title: Keys, colors and screen
summary: The KEY_ constants with their codes, the 16 text colors and their RGB equivalents, the RGB function, and the sizes of the text and graphics screens.
---

This appendix lists the values that the screen and the keyboard use. The first part gives the key codes that `KeyDown`
and `KeyHit` take. The second part gives the colors: the 16 numbers of the text screen, and the color that `RGB` makes
for the drawing commands. The last part gives the sizes that the two screens accept, and the values they have when a
program does not set them. The statements are described in chapter [[screen]] and in chapter [[drawing]].

## Key codes {#ref-keycodes}

Every key has a constant named `KEY_` followed by the key's name. `KeyDown` returns True while the key is held down,
and `KeyHit` returns True once for each press. Both take one of these constants. The code of a key is its scan code,
which is the same for all programs and does not depend on the keyboard layout. The table lists all 80 constants in the
order of their codes. Key names that are written in capitals, such as `KEY_ESCAPE`, are the names of the constants, and
they are not case-sensitive.

{{names KEY_ESCAPE, KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6, KEY_7, KEY_8, KEY_9, KEY_0, KEY_MINUS, KEY_EQUALS, KEY_BACKSPACE, KEY_TAB, KEY_Q, KEY_W, KEY_E, KEY_R, KEY_T, KEY_Y, KEY_U, KEY_I, KEY_O, KEY_P, KEY_LBRACKET, KEY_RBRACKET, KEY_ENTER, KEY_CTRL, KEY_A, KEY_S, KEY_D, KEY_F, KEY_G, KEY_H, KEY_J, KEY_K, KEY_L, KEY_SEMICOLON, KEY_APOSTROPHE, KEY_GRAVE, KEY_SHIFT, KEY_BACKSLASH, KEY_Z, KEY_X, KEY_C, KEY_V, KEY_B, KEY_N, KEY_M, KEY_COMMA, KEY_PERIOD, KEY_SLASH, KEY_RSHIFT, KEY_ALT, KEY_SPACE, KEY_F1, KEY_F2, KEY_F3, KEY_F4, KEY_F5, KEY_F6, KEY_F7, KEY_F8, KEY_F9, KEY_F10, KEY_F11, KEY_F12, KEY_RCTRL, KEY_RALT, KEY_HOME, KEY_UP, KEY_PGUP, KEY_LEFT, KEY_RIGHT, KEY_END, KEY_DOWN, KEY_PGDN, KEY_INSERT, KEY_DELETE}}

| Constant | Code | Key |
|---|---|---|
| `KEY_ESCAPE` | 1 | Escape |
| `KEY_1` | 2 | 1 |
| `KEY_2` | 3 | 2 |
| `KEY_3` | 4 | 3 |
| `KEY_4` | 5 | 4 |
| `KEY_5` | 6 | 5 |
| `KEY_6` | 7 | 6 |
| `KEY_7` | 8 | 7 |
| `KEY_8` | 9 | 8 |
| `KEY_9` | 10 | 9 |
| `KEY_0` | 11 | 0 |
| `KEY_MINUS` | 12 | - |
| `KEY_EQUALS` | 13 | = |
| `KEY_BACKSPACE` | 14 | Backspace |
| `KEY_TAB` | 15 | Tab |
| `KEY_Q` | 16 | Q |
| `KEY_W` | 17 | W |
| `KEY_E` | 18 | E |
| `KEY_R` | 19 | R |
| `KEY_T` | 20 | T |
| `KEY_Y` | 21 | Y |
| `KEY_U` | 22 | U |
| `KEY_I` | 23 | I |
| `KEY_O` | 24 | O |
| `KEY_P` | 25 | P |
| `KEY_LBRACKET` | 26 | [ |
| `KEY_RBRACKET` | 27 | ] |
| `KEY_ENTER` | 28 | Enter |
| `KEY_CTRL` | 29 | Left Ctrl |
| `KEY_A` | 30 | A |
| `KEY_S` | 31 | S |
| `KEY_D` | 32 | D |
| `KEY_F` | 33 | F |
| `KEY_G` | 34 | G |
| `KEY_H` | 35 | H |
| `KEY_J` | 36 | J |
| `KEY_K` | 37 | K |
| `KEY_L` | 38 | L |
| `KEY_SEMICOLON` | 39 | ; |
| `KEY_APOSTROPHE` | 40 | ' |
| `KEY_GRAVE` | 41 | ` |
| `KEY_SHIFT` | 42 | Left Shift |
| `KEY_BACKSLASH` | 43 | \ |
| `KEY_Z` | 44 | Z |
| `KEY_X` | 45 | X |
| `KEY_C` | 46 | C |
| `KEY_V` | 47 | V |
| `KEY_B` | 48 | B |
| `KEY_N` | 49 | N |
| `KEY_M` | 50 | M |
| `KEY_COMMA` | 51 | , |
| `KEY_PERIOD` | 52 | . |
| `KEY_SLASH` | 53 | / |
| `KEY_RSHIFT` | 54 | Right Shift |
| `KEY_ALT` | 56 | Left Alt |
| `KEY_SPACE` | 57 | Space |
| `KEY_F1` | 59 | F1 |
| `KEY_F2` | 60 | F2 |
| `KEY_F3` | 61 | F3 |
| `KEY_F4` | 62 | F4 |
| `KEY_F5` | 63 | F5 |
| `KEY_F6` | 64 | F6 |
| `KEY_F7` | 65 | F7 |
| `KEY_F8` | 66 | F8 |
| `KEY_F9` | 67 | F9 |
| `KEY_F10` | 68 | F10 |
| `KEY_F11` | 87 | F11 |
| `KEY_F12` | 88 | F12 |
| `KEY_RCTRL` | 157 | Right Ctrl |
| `KEY_RALT` | 184 | Right Alt |
| `KEY_HOME` | 199 | Home |
| `KEY_UP` | 200 | Up arrow |
| `KEY_PGUP` | 201 | Page Up |
| `KEY_LEFT` | 203 | Left arrow |
| `KEY_RIGHT` | 205 | Right arrow |
| `KEY_END` | 207 | End |
| `KEY_DOWN` | 208 | Down arrow |
| `KEY_PGDN` | 209 | Page Down |
| `KEY_INSERT` | 210 | Insert |
| `KEY_DELETE` | 211 | Delete |

The codes are not the codes of the text keys. `KeyDown` is for the keys of the keyboard, and it does not read a
character. To read the characters that the user types, use `InKey` or `Input`, as chapter [[input]] describes.

```basic
Print KEY_ESCAPE
Print KEY_LEFT
Print KEY_DELETE
```
```output
 1
 203
 211
```

## Colors

A text color is a number from 0 to 15. The `Color` statement chooses the foreground, which is the color of the
characters, and the background behind them. The text screen starts with foreground 7 (light gray) and background 0
(black). The text colors have the following values on the screen. The names are the classic QBasic color names, which are
conventional labels. They are not WasBas constants, and a program uses the numbers. The RGB column gives the same
color as a value for the drawing commands, so you can use it in a graphics screen.

| Number | Name | Hex | RGB equivalent |
|---|---|---|---|
| 0 | Black | `#000000` | `RGB(0, 0, 0)` |
| 1 | Blue | `#0000AA` | `RGB(0, 0, 170)` |
| 2 | Green | `#00AA00` | `RGB(0, 170, 0)` |
| 3 | Cyan | `#00AAAA` | `RGB(0, 170, 170)` |
| 4 | Red | `#AA0000` | `RGB(170, 0, 0)` |
| 5 | Magenta | `#AA00AA` | `RGB(170, 0, 170)` |
| 6 | Brown | `#AA5500` | `RGB(170, 85, 0)` |
| 7 | Light gray | `#AAAAAA` | `RGB(170, 170, 170)` |
| 8 | Dark gray | `#555555` | `RGB(85, 85, 85)` |
| 9 | Light blue | `#5555FF` | `RGB(85, 85, 255)` |
| 10 | Light green | `#55FF55` | `RGB(85, 255, 85)` |
| 11 | Light cyan | `#55FFFF` | `RGB(85, 255, 255)` |
| 12 | Light red | `#FF5555` | `RGB(255, 85, 85)` |
| 13 | Light magenta | `#FF55FF` | `RGB(255, 85, 255)` |
| 14 | Yellow | `#FFFF55` | `RGB(255, 255, 85)` |
| 15 | White | `#FFFFFF` | `RGB(255, 255, 255)` |

`Color` accepts only the numbers 0 to 15. The value -1 keeps the color that the screen has. Any other number, such as 16,
raises runtime error [[rt5]]. The `Color` statement has no effect on the colors that `RGB` gives to the drawing
commands, and `RGB` has no effect on the text.

```basic
Color 14, 1
Print "Yellow on blue"
Color 7, 0
Print "Back to the default"
```
```output
Yellow on blue
Back to the default
```

### RGB colors

The drawing commands take a color made by `RGB(red, green, blue)`. Each part is a number from 0 to 255. The result is
a single number, written in hexadecimal as `&HRRGGBB`, where the first two digits are red, the next two green and the
last two blue. Pure red is `RGB(255, 0, 0)`, which is `&HFF0000`.

`RGB` keeps only the lowest eight bits of each part, and it does not report a value above 255. So `RGB(256, 0, 0)` acts
like `RGB(0, 0, 0)`, and `RGB(257, 0, 0)` acts like `RGB(1, 0, 0)`. Check the values that you pass to `RGB`.

The value of a color for the drawing commands is not limited to the 16 text colors. Any combination of the three parts
is a color.

```basic graphics title="The first four text colors as drawn colors"
Screen 320, 60
Cls RGB(0, 0, 0)
Rect 0, 0, 80, 60, RGB(0, 0, 170), True
Rect 80, 0, 80, 60, RGB(170, 0, 0), True
Rect 160, 0, 80, 60, RGB(85, 255, 85), True
Rect 240, 0, 80, 60, RGB(255, 255, 255), True
```

## Screen sizes

Two screens exist, and the program uses them for different things.

| Screen | Opened by | Size | Default |
|---|---|---|---|
| Text | Print, Input and the text statements | 40 or 80 columns, and 25, 43 or 50 rows | 80 columns and 25 rows, cleared |
| Graphics | [[Screen]] and the drawing commands | Width and height from 16 to 2048 pixels | 640 by 360 pixels |

`Screen width, height` opens the graphics screen, and a second call resizes it and clears it. A side outside the range
from 16 to 2048 raises runtime error [[rt5]]. `ScreenWidth()` and `ScreenHeight()` return the current size. The `Width`
statement sets the text screen, with the columns first and the rows second. Its rows argument may be -1, which keeps the
number of rows that the screen has. Other values raise runtime error [[rt5]], and the size does not change.

```basic
Width 40, 25
Print "forty columns"
```
```output
forty columns
```

The `Color` statement sets the colors of the text screen. The `Cls` statement clears the text screen, and it may take a
text color. The graphics screen is cleared with `Cls` and an RGB color, as chapter [[drawing]] describes.
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors", "appendix/c-operators-keywords"]}
```
New:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors", "appendix/c-operators-keywords", "appendix/d-keys-colors"]}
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): appendix d, Keys, colors and screen" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-28: Appendix E, Differences from QBasic and Visual Basic

**Files:**
- Create: `documentation/wasbas-manual/en/appendix/e-differences.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `appendix` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Appendix E**

File: `documentation/wasbas-manual/en/appendix/e-differences.md`
`````markdown
---
id: differences
title: Differences from QBasic and Visual Basic
summary: Where WasBas differs from QBasic and from Visual Basic .NET, grouped by topic, with the features this version does not support and the diagnostic each one gives.
---

WasBas is a BASIC for new programs, and it borrows its words from QBasic and from Visual Basic .NET. Many programs
from those languages run with small changes. This appendix lists the differences by topic. Each difference is marked
with a QBasic note in the chapter or the reference entry where it is described, and the topics below repeat those
notes in one place.

Some features of QBasic and Visual Basic are not supported at all. For each of them, the table in the last section
gives the diagnostic that the checker reports, and what to write in its place. The checker reports these features as
the compile error WB4001, and the program does not run until they are removed. The error text names the feature.

## Types and suffixes

QBasic gives a variable its type with a suffix on its name, such as `%` or `$`. WasBas does not. A variable gets its
type with `As`, as in Visual Basic .NET. The suffixes `%`, `&`, `!` and `#` remain on literals, where they set the type
of a number, as [[types]] describes.

> [!QBASIC]
> QBasic uses suffixes such as `%` and `$` on names to give variables a type. WasBas applies the suffixes `%`, `&`, `!`
> and `#` only to literals. A variable is given its type with `As`. The string functions also accept a `$` alias,
> such as `Str$`, described in the reference entry [[Str]].

A suffix on a declared name, such as `Dim total%`, gives WB4001. A suffix on the use of a name also gives WB4001, except
the `$` of a string builtin such as `Str$`.

```basic error=WB4001
Dim total% = 3
Print total%
```

Use `As` in place of the suffix:

```basic
Dim total As Integer = 3
Print total
```
```output
 3
```

QBasic has `DEFINT` and similar statements, which give a type to all names that start with a letter. WasBas has no
`DEFINT` statement. Declare each variable with `As`, as [[structure]] describes.

Booleans are numbers in QBasic, and that is kept where a Boolean is converted to a number. A `Boolean` in WasBas
has the values `True` and `False`. Converted to a number, `False` is 0 and `True` is -1, as in Visual Basic. QBasic
programs that declare `CONST FALSE = 0` must remove that declaration, because `False` is a keyword in WasBas and cannot be a name.

> [!QBASIC]
> QBasic has no `Boolean` type and no `False` keyword; its programs often declare `CONST FALSE = 0`. WasBas keeps
> the QBasic numbers: converted to a number, `False` is 0 and `True` is -1, as in Visual Basic.

## Operators

The precedence of the operators follows the table in [[operators]], and it matches QBasic for the arithmetic operators.
One difference is common in older programs: QBasic's `AND` and `OR` always evaluate both sides. `AndAlso` and `OrElse`
are the short-circuit forms from Visual Basic, and they skip the right side when the left one decides the result.

> [!QBASIC]
> QBasic has `AND` but no short-circuit form. Its `AND` always evaluates both sides. `AndAlso` comes from Visual Basic
> and evaluates its right operand only when the left one does not decide the result.

In QBasic, the power `^` comes before a minus sign in front of a number, so `-2 ^ 2` is -4 there too. WasBas gives the same
result. Use parentheses when a program is read by people who expect the other order.

Division by zero also differs. In WasBas, the integer division `\` and `Mod` stop the program with runtime error 11, and
the `/` operator gives `Inf` or `NaN`, as [[rt11]] describes.

## Statements that differ

### Branching and error handling

WasBas has no `GoSub`, no `Return` to a line, and no `On ... GoTo`. A subroutine is a `Sub` or a `Function`, and a choice
between branches is a `Select Case` statement or an `If` block. The `On Error` and `Resume` statements are not supported
either. Errors are handled with `Try` and `Catch`.

> [!QBASIC]
> QBasic has `ON ERROR GOTO` and `RESUME`, which run code at a label after an error. WasBas uses `Try`, `Catch` and
> `End Try` instead, and the handler is a block of statements, not a jump to a label. Code in the `Catch` block
> continues after `End Try`.

A `GoSub` in a program gives WB4001, and the program does not run.

```basic error=WB4001
Gosub Show
Print "done"
End
Show:
Print "shown"
Return
```

Write the subroutine as a `Sub` and call it by name:

```basic
Sub Show()
    Print "shown"
End Sub

Show()
Print "done"
```
```output
shown
done
```

### Stop and End

`Stop` in QBasic halts the program and returns to the editor. In WasBas, the `Stop` statement compiles to nothing and does
not halt the program. The stopped state comes only from the IDE's Stop button. A program that must halt uses [[End]].
Check every `Stop` in a program that you port from QBasic.

> [!QBASIC]
> In QBasic, `STOP` halts the program and returns to the editor. In WasBas, `Stop` compiles to nothing, so a program that must halt uses [[End]].

### Loops

QBasic's `NEXT j, i` closes two loops at once. WasBas needs one `Next` for each `For`, so write two `Next` lines.
`Exit For` and `Exit Do` exist in both. `Continue` and `Exit While` exist only in WasBas and Visual Basic .NET.

> [!QBASIC]
> QBasic has `EXIT FOR` and `EXIT DO`, but no `Exit While` and no `Continue`. Visual Basic .NET has all of them and
> WasBas has them too.

Visual Basic .NET can declare the counter of a `For` loop in the loop itself, as in `For i As Integer = 1 To 10`. In
WasBas, declare the counter before the loop, as [[loops]] shows. As in QBasic, the end value and the step are evaluated
only once, when the loop starts.

### Procedures

QBasic passes arguments by reference unless the parameter is marked `ByVal`. WasBas and Visual Basic .NET do the
opposite: they pass by value unless the parameter is marked `ByRef`.

> [!QBASIC]
> QBasic passes arguments by reference unless the parameter is marked `ByVal`. WasBas and Visual Basic .NET do the
> opposite: they pass by value unless the parameter is marked `ByRef`.

QBasic marks the result type of a `FUNCTION` with a suffix, as in `FUNCTION Half! (x!)`. WasBas uses `As` for it.
QBasic has no `Return` with a value, and a function there assigns to its own name. WasBas accepts that form too, and it
also accepts `Return` with a value, as in Visual Basic .NET.

QBasic needs `DIM SHARED` at the top of the module so that a `Sub` can see a module variable. WasBas procedures see every
top-level variable without it, as the first example of [[procedures]] shows.

The `STATIC` statement in QBasic takes no initial value. In WasBas, a `Static` variable takes a constant as its initial
value.

### Screen, sound and time

QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
as in `Screen 320, 180`, and [[screen]] describes the sizes that are allowed.

> [!QBASIC]
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
> and `ScreenWidth` and `ScreenHeight` describe the graphics screen. The `Width` statement is different: it sets the number of
> columns of the text console, 40 or 80.

QBasic has no `Flip`. Smooth animation there needs a second screen page and `PCOPY`. In WasBas, `Flip` shows the frame
that has been drawn, as [[drawing]] describes. QBasic games usually check the time with `TIMER` and draw on a second screen
page. WasBas uses `FixedStep` and `Flip` for the same purpose.

QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.

QBasic's `SOUND` takes its length in clock ticks, not milliseconds, and it has no wave argument. WasBas's `Sound` takes
milliseconds and an optional wave. QBasic has `SOUND freq, duration` and `BEEP`. WasBas has the same two ideas as `Sound`
and `Beep`, but a tone is queued, and the program goes on at once. `LoadSound` and `PlaySound` have no QBasic counterpart.

### Keyboard

QBasic reads the keyboard with `INKEY$`, which returns the character or the two-character code of an extended key. WasBas
has `InKey` for this, and its codes match the QBasic codes of the arrow and function keys. QBasic has no `KeyDown`; WasBas
adds it, and it reads the keys by the `KEY_` constants that [[keys-colors]] lists.

### Text

QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.

QBasic's `TAB(n)` is a function that moves the print position to column *n* inside a `PRINT` statement. WasBas has no
`TAB(n)` function. The reference entry [[TAB]] describes what WasBas provides in its place.

`FIX` in QBasic and `Fix` in Visual Basic behave the same way, and WasBas has `Fix` with the same rule.

## Classes, generics and collections

QBasic has no classes, no `New` for objects, no `Me`, and no operator overloading. The class features of WasBas are in
[[classes]], and they follow Visual Basic .NET for the keywords `New`, `Me` and `Operator`.

> [!QBASIC]
> QBasic has no classes, so it has no `New` for objects. Visual Basic .NET creates objects with `New` in the same way as
> WasBas.

QBasic has no generic procedures. Visual Basic .NET writes them with the same `(Of T)` syntax as WasBas, but it also lets
you add constraints with `As`. WasBas has no constraints, as the section on limits in [[generics]] explains.

QBasic has no queues and no stacks in its language. Programs there keep an array and an index of their own, which WasBas
allows too (chapter [[arrays]]). The prelude classes do that work for you, and they check for an empty collection.

QBasic has no `Throw` statement and no exceptions. `Throw` works as in Visual Basic .NET. The `CType` function comes from
Visual Basic .NET, since QBasic has no `CType`. Its conversion functions are `CINT`, `CLNG`, `CSNG` and `CDBL`, which
WasBas also has.

## Not supported in this version

These features are read by the checker and reported with WB4001. The program stops at the compile error and does not
run. Remove the feature or write its replacement from the list.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `GoSub` and `Return` to a line | WB4001, `GoSub` | A `Sub` or a `Function` |
| `On ... GoTo` and `On ... GoSub` | WB4001, the `On` statement | `Select Case` or an `If` block |
| `On Error` and `Resume` | WB4001, the `On` statement | `Try` and `Catch` |
| Type suffix on a declared name, such as `Dim total%` | WB4001, `Type suffix '%'` | `As` with a type |
| Type suffix on a use of a name, except `$` on a string builtin | WB4001, `Type suffix` | The variable's declared type |
| Assigning a whole array to another array | WB4001, `Array assignment` | A `For` loop that copies the elements |
| An initial value for a fixed-size array in `Dim` | WB4001, `Array initializer` | Assign the elements after the `Dim` |
| `$DIALECT QB` | WB4001, `QB dialect` | Remove the metacommand |
| `AddressOf`, `Handles`, `Event`, `RaiseEvent`, `WithEvents` | WB4001, the word | Procedures and class members |
| `With`, `Using`, `SyncLock` | WB4001, the word | Plain statements, or a variable for the object |
| `Module`, `Namespace`, `Structure` | WB4001, the word | Top-level declarations, or a `Class` or a `Type` |
| `Friend`, `Shadows`, `Overloads`, `NotOverridable`, `WriteOnly` | WB4001, the word | The default access, or remove the word |

Section [[compile-errors]] describes WB4001 and the other compile errors.
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors", "appendix/c-operators-keywords", "appendix/d-keys-colors"]}
```
New:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors", "appendix/c-operators-keywords", "appendix/d-keys-colors", "appendix/e-differences"]}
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
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): appendix e, Differences from QBasic and Visual Basic" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M9-29: Appendix F, Glossary

**Files:**
- Create: `documentation/wasbas-manual/en/appendix/f-glossary.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `appendix` line)
- Modify: `documentation/wasbas-manual/manual.json` (`"coverage": "complete"`, H-11)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write Appendix F**

File: `documentation/wasbas-manual/en/appendix/f-glossary.md`
`````markdown
---
id: glossary
title: Glossary
summary: The terms of the handbook, each with a short definition and the place that explains it.
---

This glossary lists the terms that the handbook introduces in italics, and a few words that a beginner may look up. Each entry gives a short definition and the place where the handbook explains the term in full.

## A

**Access level.** The setting of a class member that says where code may use it. The handbook describes the three levels in its chapter on classes. See [[classes]].

**Accumulator.** A variable that collects a result pass by pass, such as a running total. See [[loops]].

**Alpha.** The transparency of later drawing, where 0 is fully transparent and 1 is fully opaque. See [[drawing-commands]] and [[SetAlpha]].

**Argument.** The value that a caller passes to a procedure for one of its parameters. An argument can be a variable, a literal or an expression. See [[procedures]] and [[Call]].

**Arithmetic operators.** The symbols that calculate with numbers, such as the plus sign and the minus sign. See [[variables]] and [[operators]].

**Array.** A numbered row of values of one type. Each value is an element, and the number that you write in parentheses after the name is its index. See [[arrays]], [[Dim]] and [[ReDim]].

**Assignment.** A statement that stores a value in a variable. The equals sign in an assignment does not compare two values. See [[decisions]] and [[Let]].

**Auto-property.** A property that stores its value like a field, so it needs no Get or Set code. See [[classes]] and [[Property]].

## B

**Banker's rounding.** The rule that rounds a number lying exactly halfway between two whole numbers to the even one. It keeps the totals of many rounded values from drifting up or down. See [[math]], [[CInt]] and [[CLng]].

**Base class.** The class that another class inherits from. See [[inheritance]] and [[Inherits]].

**Body.** The statements between For and Next, which run once in each pass of the loop. See [[loops]] and [[For]].

**Boolean.** A type whose values are True and False. Conditions are tests that give a Boolean result. See [[types]] and [[Boolean]].

**Branch.** One of the two parts of an If statement. Exactly one branch runs, and the program continues after End If. See [[decisions]] and [[If]].

**Build profile.** The setting that chooses how the program is built. The profiles are Debug, IDE and Release, and the choice changes the build, not what the program prints. See [[ide]] and [[performance]].

## C

**Callback.** A function value that a procedure receives as a parameter and calls, so that the caller decides what happens. See [[lambdas]].

**Callback slot.** A field of a `Sub` type in a class. It holds a callback that the class calls when one is set, and the class does nothing while the field is `Nothing`. See [[lambdas]].

**Callout.** A box beside the text that gives a short note. The handbook has four kinds of callout: TIP, NOTE, WARNING and QBASIC. See [[welcome]].

**Camera.** The part of the graphics that maps a point of the world to a pixel of the graphics screen. The camera lets the world be larger than the screen. See [[camera]] and [[Camera]].

**Captured variable.** A local variable or parameter of a procedure that a lambda uses. It lives on for as long as a lambda refers to it, and the procedure and its lambdas share the one variable. See [[lambdas]].

**Cast.** The conversion of an object from a base class type to a derived class type. WasBas offers three casts: [[CType]], [[DirectCast]] and [[TryCast]]. See [[inheritance]].

**Character.** One code unit of the UTF-16 encoding. Most characters take one code unit, and a character outside the first 65,536 codes takes two. See [[strings]], [[Asc]] and [[Chr]].

**Class.** A plan for objects. It describes the fields that each object holds and the methods that work on them. See [[classes]] and [[Class]].

**Closure.** A lambda that uses a local variable of the procedure in which it was written, and so keeps that variable alive. See [[lambdas]].

**Code unit.** The unit of the UTF-16 encoding in which WasBas counts text. The size of a string is counted in code units. See [[strings]] and [[types]].

**Collection.** A group of values that a class holds and gives operations on. WasBas ships several collections in its prelude, such as [[List]], [[Map]], [[Set]], [[Queue]] and [[Stack]]. See [[collections]].

**Comment.** Text that explains the program to the reader. A comment starts with an apostrophe. See [[ide]].

**Comparison function.** The function that [[List.Sort]] takes. It receives two items and returns an Integer that tells their order. See [[collections]].

**Compile error.** An error that the compiler finds before the program starts. Its code has the form WB followed by four digits, such as WB1010. See [[errors]] and [[compile-errors]].

**Condition.** A test that is True or False and decides which branch runs. You write a condition with comparisons, and combine conditions with And, Or and Not. See [[decisions]] and [[If]].

**Constant.** A named value that is declared with [[Const]] and cannot be changed. See [[variables]] and [[Const]].

**Constructor.** The Sub New of a class. WasBas runs it once for every New, after the object exists. See [[classes]] and [[New]].

**Counter.** The numeric variable of a For loop, which holds the current value of the loop. See [[loops]] and [[For]].

**Cross-reference.** A name in the text that you can look up. In the handbook a cross-reference is a link. See [[welcome]].

## D

**Default property.** A parameterized property that a class names as its default property. See [[classes]] and [[Property]].

**Default value.** The value that a new variable starts with. The default depends on the type of the variable. See [[variables]] and [[types]].

**Derived class.** A class that inherits from a base class, and states only what it adds or changes. See [[inheritance]] and [[Inherits]].

**Diagnostic.** A message from the checker about a problem in the program. A diagnostic has a severity, a code and a message. See [[compile-errors]].

**Dialect.** A version of a language with its own details. WasBas is a dialect of BASIC. See [[welcome]].

**Dimension.** The word that gives the statement [[Dim]] its name. Dim creates a variable, and the name is short for dimension. See [[variables]] and [[Dim]].

## E

**Endless loop.** A loop whose condition never changes, so the loop never ends. See [[loops]], [[Do]] and [[While]].

**Entry file.** The file that starts a project, named in the project's settings file. See [[ide]] and [[modules]].

**Entry module.** The module whose statements run when the program starts. It is usually called main.bas. See [[modules]].

**Enumeration.** A named set of values, declared with [[Enum]], such as Low, Medium and High. A program can then write the name instead of a bare number. See [[enums-operators]] and [[Enum]].

**Event.** Something that happens at one moment, such as a key press. A held key is a state, and a key press is an event. See [[input-devices]] and [[KeyHit]].

**Example.** A short program with a title and a box around the code. An example that prints anything is followed by an output block. See [[welcome]].

**Exception.** An error object that a program raises on purpose with [[Throw]], or a runtime error that a program catches with [[Try]]. See [[errors]] and [[exceptions]].

**Expression.** A combination of values, variables and operators that WasBas works out to one value. See [[operators]] and [[variables]].

## F

**Field.** A named part of a user-defined type or of a class, which holds data. See [[user-types]], [[classes]] and [[Type]].

**Fixed step.** An update that runs at a fixed rate, so that a game plays at the same speed on every display. See [[complete-game]] and [[FixedStep]].

**Frame.** One pass of the game loop. In each frame the program clears the screen and draws the picture for that moment. See [[moving-pictures]] and [[Flip]].

**Fuel check.** A counter that the compiled code updates at each loop pass and at each entry into a recursive procedure. When the counter runs out, the program stops with a limit error. See [[performance]].

**Function type.** The type of a function value. It says how many parameters the function takes and what it returns, and it is written as Function(T1, T2) As R or as Sub(T1, T2). See [[lambdas]] and [[Function]].

## G

**Game loop.** The loop that runs one frame after another, and that keeps a game going. See [[moving-pictures]].

**Generic.** A class or procedure that states a job once and leaves the type open. The compiler gives the open type a real type when the code uses it. See [[generics]].

**Graphics screen.** The picture on which a program draws, and whose size you choose with [[Screen]]. See [[screen]].

## H

**Handle.** An Integer that [[CreateImage]] and [[LoadImage]] return to name an image. See [[images]].

**Hash.** The computation of a number from a key, which a [[Map]] or a [[Set]] uses to find the place where the key is stored. See [[collections]].

**Headers only.** The form of the members of an interface. A member has a name and its parameters and type, but no code. See [[interfaces]] and [[Interface]].

**Held function.** A function that tells you whether a key or a button is down right now, such as [[KeyDown]]. It returns True for every frame while the key stays down. See [[input-devices]].

**Hit function.** A function that tells you whether a key or a button has been pressed since you last asked, such as [[KeyHit]]. It returns True once for each press. See [[input-devices]].

## I

**IDE.** The window in which you write, check, run and save WasBas programs. IDE stands for integrated development environment. See [[ide]].

**Image.** A rectangle of pixels that lives in memory. You draw it on the graphics screen with [[DrawImage]]. See [[images]].

**Implements.** The promise that a class makes when it implements an interface: to have every member of that interface. See [[interfaces]] and [[Implements]].

**Inheritance.** The way that one class takes over the fields, methods and properties of another class. See [[inheritance]] and [[Inherits]].

**Instance.** An object that you make from a class. See [[classes]] and [[New]].

**Interface.** A list of members, such as methods and properties, without any code. It says what an object can do. See [[interfaces]] and [[Interface]].

**Item.** In a syntax box, the placeholder for one entry of a list, such as one value of a DATA statement. The three dots after an item mean that more items may follow. See [[welcome]] and [[data]].

## K

**Key code.** An Integer that names one key. WasBas has one constant for each key on its key table, such as [[KEY_LEFT]]. See [[input-devices]].

**Keyword.** A word that WasBas gives a fixed meaning, such as [[Dim]] or [[Print]]. In a syntax box, the word keyword is a placeholder for such a word. See [[welcome]].

## L

**Lambda.** A function that has no name and is written where it is needed. A lambda is a value, so you can store it, pass it and return it. See [[lambdas]].

**Literal.** A value that you write directly in the program, such as 5 or a text in quotation marks. Its type comes from its form. See [[types]].

**Loop.** A group of statements that the program repeats. WasBas has loops such as [[For]], [[Do]] and [[While]]. See [[loops]].

## M

**Method.** A procedure that belongs to a class and works on the data of its objects. See [[classes]].

**Module.** One file of a program. A program can be spread over several modules. See [[modules]] and [[Import]].

**MustInherit.** The marker of an abstract class. You cannot create an object from it, and each class that inherits from it must supply the members marked MustOverride. See [[inheritance]].

## N

**Names kept.** The property of a compiled module that carries the names of procedures and variables, so that the debugger can show them. See [[performance]].

**Nested loop.** A loop inside the body of another loop. See [[loops]].

**Number.** In a DATA statement, a number literal with an optional plus or minus sign in front. See [[data]] and [[Data]].

## O

**Off-by-one error.** A mistake in which a loop runs one pass too many or one pass too few. See [[loops]].

**Operator.** A symbol that combines values, such as the plus sign. A class or a user-defined type can also get its own operators, which are procedures. See [[variables]], [[operators]] and [[enums-operators]].

**Output block.** The box below an example that shows exactly what the program prints, character for character. See [[welcome]].

**Override.** The replacement of a method of the base class by a method of the derived class. The base method is marked Overridable, and the derived method is marked Overrides. See [[inheritance]].

## P

**Pad.** A gamepad. WasBas can read up to four pads, which are numbered 1 to 4, and each pad has buttons and sticks. See [[input-devices]] and [[JoyCount]].

**Pass.** One run through the body of a loop. See [[loops]].

**Pixel.** One of the small dots that a picture is made of. WasBas lets you set each pixel with [[SetPixel]]. See [[drawing]].

**Precedence.** The fixed order in which the operators of an expression are worked out. See [[variables]] and [[operators]].

**Prelude.** The set of modules that the language provides without any file of your own. See [[modules]] and [[collections]].

**Preview.** An example that opens in a read-only workspace. A preview runs, but its changes cannot be saved. See [[ide]].

**Print zone.** A column block that is 14 columns wide. A comma between two items in [[Print]] moves the second item to the next print zone. See [[first-program]].

**Procedure.** A named block of statements that you can call from several places in a program. A [[Sub]] does a job and returns nothing, and a [[Function]] gives back a value. See [[procedures]].

**Program.** A list of statements that the computer carries out. See [[welcome]].

**Project.** A folder of WasBas files. The IDE keeps every project in a folder called WasBas. See [[ide]].

**Prompt.** The text in quotation marks that [[Input]] shows before it waits for an answer. The prompt is optional. See [[input]].

**Property.** A member that looks like a field from outside and runs code when it is read or written. A full property has a Get accessor and a Set accessor. See [[classes]] and [[Property]].

## R

**Reference.** The value that a variable of a class type holds. It refers to an object and is not the object itself, and a variable with no New refers to [[Nothing]]. See [[classes]].

**Runner.** The pane of the IDE that shows the text screen and the graphics screen of a running program. See [[ide]].

**Runtime error.** An error that happens while the program runs. The program stops at the line where the error happens. See [[errors]] and [[runtime-errors]].

## S

**Seed.** The number that starts a random sequence. The same seed always gives the same sequence. See [[math]] and [[Randomize]].

**Sentinel.** A special value that means no more data, and that a loop reads to stop. See [[loops]].

**Single-file project.** A .bas file that is outside a WasBas project folder and opens on its own. See [[ide]].

**Sound effect.** A sound file that the project keeps in its assets folder. You load it with [[LoadSound]] and play it with [[PlaySound]]. See [[sound]].

**Sprite sheet.** An image whose cells are numbered from 0. [[DrawSprite]] draws one of the cells. See [[screen]] and [[images]].

**Stable.** A sort that keeps the order of items that compare as equal. [[List.Sort]] is stable. See [[collections]].

**State.** The condition of a device at the moment you ask, such as a key that is held down. See [[input-devices]].

**Statement.** An instruction of a program. Most statements start with a word that tells the computer what to do. See [[first-program]].

**String.** A piece of text. WasBas prints a string exactly as you wrote it. See [[strings]] and [[String]].

**Surrogate pair.** The two code units that together make one character outside the first 65,536 codes. See [[strings]].

**Syntax box.** The box that shows the form of a statement. A syntax box is not a program and is never run. See [[welcome]].

## T

**Target.** The place where a lambda gets its types from, such as a variable declaration with a function type. See [[lambdas]].

**Text screen.** The screen on which the program prints text. It has 25 rows and 80 columns. See [[ide]] and [[Print]].

**Tone.** A sound that the program makes itself with [[Beep]] or [[Sound]], at a given pitch and for a given time. See [[sound]].

**Touch.** One finger on a touch screen. [[TouchCount]] returns the number of fingers. See [[input-devices]].

**Type.** The kind of value that a variable may hold, and the amount of memory that the variable needs. See [[variables]], [[types]] and [[Type]].

**Type parameter.** The name, such as T, that a generic class or procedure writes after its name in the form (Of T). See [[generics]].

## U

**User-defined type.** A type that groups several fields under one name. You declare it with [[Type]] and End Type. See [[user-types]].

## V

**Variable.** A place in memory that a program can keep a value in and find again. A variable has a name, a type and a current value. See [[variables]] and [[Dim]].

**Virtual clock.** The clock of the program's time. It starts at 0, moves only when the program calls [[Sleep]] or [[Flip]], and gives the same numbers on every run. See [[time]].

## W

**WebAssembly.** The compact code format into which WasBas turns your program. See [[welcome]].

**World.** The coordinate space of a game. Each coordinate is a point of the world, and the camera maps it to a pixel. See [[camera]].

## Z

**Zoom.** The scale of the camera. 1 is normal, 2 makes everything twice as large, and 0.5 halves it. See [[camera]] and [[Camera]].
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors", "appendix/c-operators-keywords", "appendix/d-keys-colors", "appendix/e-differences"]}
```
New:
```json
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors", "appendix/b-runtime-errors", "appendix/c-operators-keywords", "appendix/d-keys-colors", "appendix/e-differences", "appendix/f-glossary"]}
```

- [ ] **Step 3: Switch coverage to complete (H-11)**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
  "coverage": "partial",
```
New:
```json
  "coverage": "complete",
```

- [ ] **Step 4: Run the full build (the part's PDF, H-20)**

```bash
npm run build:wasbas-manual
```
Expected: exit 0 and the lines `pdf: <N> pages, <M> bytes` and `pdf: <k> fonts embedded`; no Type 3 font for Inter (B4). No `pending link` line is left: with coverage `complete` an unresolved reference fails the build.

- [ ] **Step 5: Check freshness and run the tests**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
```
Expected: `wasbas-manual: up to date` and `ok` for every package. `TestCoverage` now runs in `complete` mode and passes: every name has an entry.

- [ ] **Step 6: Run the browser smoke once**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestWasBasManualBrowser$' -count=1
```
Expected: `ok`.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): appendix f, Glossary, coverage complete and the final PDF" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`, including `wasbas-handbook.pdf`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

