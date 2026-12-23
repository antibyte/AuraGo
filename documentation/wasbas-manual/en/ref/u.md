---
id: reference-u
title: UBound to UShort
summary: Work with arrays, strings, URL components, loops, unsigned integers and the update of 2D particles.
---

Use [[UrlEncode]] on individual parameter names and values. Keep separators such as `?`, `&` and `=` outside the encoded components.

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

## UInteger {#ref-uinteger}

`Dim count As UInteger = 4294967295UI` stores an unsigned 32-bit whole number. Zero is the minimum.

## ULong {#ref-ulong}

`Dim count As ULong = 18446744073709551615UL` stores an unsigned 64-bit whole number. Zero is the minimum.

## Understand {#ref-understand}

*Function*

```syntax
Understand(text As String [, tool, tool …]) As Understanding
```

Lets the model choose Tool Subs for the text and runs the chosen ones. Without tool names, every Tool Sub of the program is offered. With tool names, only those Tool Subs are offered for this call, which is the tool set. The model never writes reply text. It only chooses tools and fills in their arguments.

#### Parameters
- *text* — what the player said, 1 to 4000 UTF-16 units.
- *tool* — the names of Tool Subs of the program, written as names and not as expressions.

#### Returns
An [[Understanding]]: the calls that ran, the number of calls that were refused or withheld, the engine's confidence and the reason when no call ran.

#### Errors
- [[rt92]] when needle3 is not available and [[rt93]] when the engine fails. [[AiReason]] gives the reason.
- [[rt5]] for an empty text or one over 4000 units.
- WB2613 at compile time when the program has no Tool Sub, WB2612 when a name is not a Tool Sub and WB2617 when an argument is not a name. WB3206 is a warning above five tools.

#### Remarks
- **How a call runs.** Each call of the model is checked against the JSON of its tool before anything runs. A call with an unknown tool, a wrong type, a whole number with a fraction, a value out of range, an enum value that is no member, a missing required parameter or an unknown argument is refused. Refused calls are counted in [[Understanding.Rejected]]. The calls that pass run in the order the model gave them, in the main program. No Tool Sub runs before every check of its own call has passed. A tool or argument name from the model's answer is cut to 40 characters in the refusal text, and control characters in it are replaced.
- **Limit.** One answer of the model runs at most 8 Tool Sub calls. Further calls in the same answer are not run; they are counted in [[Understanding.Rejected]].
- **Keep the tool sets small.** Use three to five distinct tools for one situation, and switch the set per scene by naming different tools at each call. In the measurements, three distinct tools were right in 5 of 5 sentences. Five, eight and twelve tools with one generic `use` tool were right in 1, 1 and 2 of 5.
- **English is more reliable than German.** On a 20-sentence adventure parser, plain descriptions were right for 55 % of the English sentences and for 25 % of the German ones. With synonym lists and trigger words it was 90 % and 70 %. German tool names did not help.
- **Compound commands are missed.** A sentence such as `take the lamp and go north` often gives only one of its two calls. Split the sentence yourself and call `Understand` once per part.
- **Trigger words** (see [[When]]) make the model choose the tool that owns them, even when its argument is weak. Use verbs or phrases that one tool owns, never a noun that another tool needs.
- **Confidence is for display.** The engine itself withholds calls it doubts, and they count in [[Understanding.Rejected]]. The program has no threshold setting. Show [[AiConfidence]] if you like, and do not use it to filter calls.
- **Every call starts a new conversation**, so calls do not influence each other.
- **Models.** Understand needs needle3 only. A missing whistle or mirage model does not affect it, because each job waits only for its own model. [[AiReady]] and [[AiWait]] still look at every model that the program needs.

#### Example
```basic
' Opens a door or a box. Also: open, öffne, aufmachen.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
Try
    Dim u As Understanding = Understand("open the door", Open)
    Print "no error"
Catch e As RuntimeError
    Print "understand " & e.Number & " " & AiReason()
End Try
```
```output
understand 92 missing
```

A program with two tool sets names the tools of each scene at its call sites:

```basic no-run
' Takes an item. Also: grab, pick up, nimm.
Tool Sub Take(item As String) When "take", "grab", "pick up", "nimm"
    Print "take " & item
End Sub
' Looks at something. Also: look, see, schau.
Tool Sub Look(target As String)
    Print "look " & target
End Sub
Dim u As Understanding
u = Understand("take the lantern", Take)
Print u.Calls.Count
```

#### See also
[[Understanding]] · [[StartUnderstand]] · [[When]] · [[Tool]] · [[AiConfidence]]

## Understanding {#cls-understanding}

*Class*

```syntax
Dim *name* As Understanding
```

The result of [[Understand]]: the calls that ran, the number of calls that were refused or withheld, the engine's confidence and the reason when no call ran.

#### Remarks
- Reading the members does not call the model again.

#### Example
```basic
Dim u As New Understanding()
Print "calls " & u.Calls.Count & ", rejected " & u.Rejected
```
```output
calls 0, rejected 0
```

#### See also
[[Understand]] · [[ToolCall]] · [[AiConfidence]]

### Understanding.New {#cls-understanding-new}

```syntax
Dim *name* As New Understanding()
```

The constructor. It sets [[Understanding.Calls]] to an empty list. [[Understand]] returns finished results, so a program rarely calls it.

#### Example
```basic
Dim u As New Understanding()
Print "confidence " & u.Confidence
```
```output
confidence 0
```

#### See also
[[Understanding]]

### Understanding.Calls {#cls-understanding-calls}

```syntax
*result*.Calls
```

A `List(Of ToolCall)` of the calls that ran, in the order that the model gave them. Each item has the [[ToolCall.Name]] and the [[ToolCall.Arguments]] of the call.

#### Example
```basic no-run
' Looks at something. Also: look, see, schau.
Tool Sub Look(target As String)
    Print "look " & target
End Sub
Dim u As Understanding
u = Understand("look at the door", Look)
For Each c In u.Calls
    Print c.Name & ": " & c.Arguments
Next
```

#### See also
[[ToolCall]] · [[Understanding.Rejected]]

### Understanding.Rejected {#cls-understanding-rejected}

```syntax
*result*.Rejected
```

An `Integer`: the calls that the engine withheld, plus the calls that the checks of [[Understand]] refused, and the calls beyond the limit of 8 in one answer.

#### Example
```basic no-run
' Looks at something. Also: look, see, schau.
Tool Sub Look(target As String)
    Print "look " & target
End Sub
Dim u As Understanding
u = Understand("look at the door", Look)
Print u.Rejected & " refused or withheld"
```

#### See also
[[Understanding.Calls]] · [[Understanding.Reason]]

### Understanding.Confidence {#cls-understanding-confidence}

```syntax
*result*.Confidence
```

A `Double` that the engine gave with the answer. It is for display only. [[AiConfidence]] gives the same value for the last finished call.

#### See also
[[AiConfidence]] · [[Understanding.Reason]]

### Understanding.Reason {#cls-understanding-reason}

```syntax
*result*.Reason
```

A `String` that says why no call ran:
- `""` when at least one call ran;
- `refused: <text>` for the first refused call;
- `withheld` when only withheld calls came back;
- `no call` when the model gave neither a call nor a withheld one.

#### Example
```basic no-run
' Looks at something. Also: look, see, schau.
Tool Sub Look(target As String)
    Print "look " & target
End Sub
Dim u As Understanding
u = Understand("look at the door", Look)
If u.Reason <> "" Then Print "no call: " & u.Reason
```

#### See also
[[Understanding.Rejected]] · [[AiReason]]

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

## UpdateParticles {#ref-updateparticles}

*Sub*

```syntax
UpdateParticles [*dt*]
```

Moves every particle of every emitter on by *dt* seconds. New particles start, all particles move, age and meet surfaces, old ones die, and chain bursts run. `UpdateParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *dt* — the time step in seconds, 0 or more. -1, the default, uses [[DeltaTime]], the length of the last frame.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *dt* is below 0 and not -1. The error reports the line of the call.

#### Remarks
- Call it once per frame, before [[DrawParticles]]. A second call in the same frame makes the effects run twice as fast.
- A *dt* above 0.1 counts as 0.1, so a long pause, such as a switch to another browser tab, cannot throw particles across walls. A *dt* of 0 moves nothing.
- The interpreter and the pictures of the handbook use a fixed 1/60 second per frame. In the browser, [[DeltaTime]] follows the real frame time.
- One update works through the emitters in the order in which they were created. Each emitter sends out the particles of its rate, feels the zones, moves its particles, lets them meet grounds and walls, and removes those whose life is over. Then the chain bursts of [[ParticleOnDeath]] and [[ParticleOnHit]] run.
- To pause the effects, skip the call. For slow motion, pass a smaller *dt*. A fixed *dt*, such as `1 / 60`, gives the same result on every computer.
- Before the first emitter is created, the call does nothing.

#### Example
```basic
' A step of 1 second counts as 0.1, so particles with a life of 0.25 seconds survive it
Dim puff As Integer = CreateParticles(100)
ParticleRate puff, 0, 0.25
ParticleBurst puff, 40
UpdateParticles 1
Print "after a step of 1 second: " & ParticleCount(puff)
UpdateParticles 0.1
UpdateParticles 0.1
Print "after two more steps of 0.1: " & ParticleCount(puff)
```
```output
after a step of 1 second: 40
after two more steps of 0.1: 0
```

```basic runtime-error=5
' Mistake: a time step cannot be negative; only -1 has a meaning
Dim fx As Integer = CreateParticles(10)
UpdateParticles -2
```

#### See also
[[DrawParticles]] · [[DeltaTime]] · [[FixedStep]] · [[ParticleRate]] · [[particles]]

## UrlDecode {#ref-urldecode}

{{signatures UrlDecode}}

Decodes one percent-encoded UTF-8 component. A plus stays a plus.

#### Parameters
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Encode individual components only. Percent encoding is independent of network permission.

#### Example
```basic
Print UrlDecode("a%2Fb")
```
```output
a/b
```

#### See also
[[UrlEncode]] · [[HttpGet]]

## UrlEncode {#ref-urlencode}

{{signatures UrlEncode}}

Percent-encodes one UTF-8 URL component.

#### Parameters
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Encode individual components only. Percent encoding is independent of network permission.

#### Example
```basic
Print UrlEncode("a/b c")
```
```output
a%2Fb%20c
```

#### See also
[[UrlDecode]] · [[HttpGet]]

## UseCores {#ref-usecores}

*Statement*

```syntax
UseCores *n*
```

Sets how many cores a `Parallel For` loop may use. The value is kept between 1 and [[CpuCount]]. The default is
[[CpuCount]]. `UseCores` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *n* — the number of cores, an `Integer`. A value below 1 becomes 1, and a value above [[CpuCount]] becomes [[CpuCount]].

#### Returns
Nothing.

#### Errors
None.

#### Remarks
- `UseCores` changes the speed of a `Parallel For` loop, not its result. Chapter [[threads]] explains why.
- With one core, `Parallel For` runs its chunks one after another on the main program. The chunks still work on copies, so the result is the same as on many cores.

#### Example
```basic
Dim total As Long
Dim i As Integer
UseCores 1
Parallel For i = 1 To 100
    total += i
Next
Print "one core " & total
```
```output
one core 5050
```

#### See also
[[CpuCount]] · [[threads]]

## UShort {#ref-ushort}

*Type*

```syntax
Dim *name* As UShort [= *value*]
```

A 16-bit whole number without a sign. Its values run from 0 to 65535. A new `UShort` variable starts as 0.

#### Remarks
- Arithmetic on two `UShort` values gives a `UShort` and wraps around at the limits: 0 - 1 is 65535. With
  `Option Checked On`, an overflow raises runtime error [[rt6]] instead.
- A `UShort` and a [[Short]] give an `Integer`, the narrowest type that holds both ranges.
- Convert a wider value with [[CUShort]]. [[Byte]] describes the rules that all small whole-number types share.

#### Example
```basic
' UShort runs from 0 to 65535 and wraps around below 0
Dim u As UShort = 0
Print u - CUShort(1)
```
```output
 65535
```

#### See also
[[CUShort]] · [[Short]] · [[Byte]] · [[types]]

## Using {#ref-using}

`Using r As New Resource()` opens a block ending with `End Using`. The block calls `Dispose()` on each acquired resource in reverse order, including on early exit or error.
