---
id: reference-j
title: Job to JsonValue
summary: The background job of the AI functions, read gamepads and work with JSON documents.
---

JSON documents are strings. An empty pointer selects the root. Use `/users/0/name` to read the name of the first user. In keys write `~1` for a slash and `~0` for a tilde. Keys are case-sensitive. Numbers use double precision. Keep long identifiers in strings. Object keys are sorted on output. Inputs are limited to 1 MiB of UTF-8 and 64 levels.

## Job(Of T) {#cls-job}

*Class*

```syntax
Dim *name* = StartEmbed(*text*)
```

A model call that runs in the background. [[StartUnderstand]], [[StartExtract]], [[StartEmbed]], [[StartTranscribe]] and [[StartDescribe]] return a job at once. The plain functions [[Understand]], [[Extract]], [[Embed]], [[Transcribe]] and [[Describe]] wait for their job and return its value. *T* is one of [[Understanding]], [[Transcript]], [[Scene]], a record type that [[Extract]] fills, or `Single()` for [[Embed]].

#### Remarks
- Jobs run one at a time, in the order they were started. At most 64 jobs are live at once. A start that would be the 65th raises error 7 (Out of memory).
- A job keeps the text of [[AiContext]] that was set when it started.
- A failed job raises [[rt92]], [[rt93]] or [[rt94]] on every read of [[Job.Result]]. [[Job.Done]], [[Job.Wait]] and [[Job.Success]] never raise.
- A finished job keeps its value. Reading [[Job.Result]] again returns the same value.

#### Example
```basic
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
Print j.Done & " " & j.Success
Try
    Dim v() As Single = j.Result
    Print "vector"
Catch e As RuntimeError
    Print "result " & e.Number & " " & AiReason()
End Try
```
```output
True False
result 92 missing
```

#### See also
[[StartEmbed]] · [[Job.Done]] · [[Job.Result]] · [[threads]]

### Job.Done {#cls-job-done}

```syntax
*job*.Done
```

A read-only `Boolean` property. It is True when the job has finished, failed or been cancelled.

#### Remarks
- While the job is pending, each read lets the rest of the program run for one turn. A loop that waits with `Done` therefore makes progress.

#### Example
```basic no-run
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
Do While Not j.Done
Loop
Print "finished"
```

#### See also
[[Job.Wait]] · [[Job.Success]] · [[WaitAny]]

### Job.Wait {#cls-job-wait}

```syntax
*job*.Wait()
```

Waits until the job has finished, failed or been cancelled. It never raises an error. [[Job.Result]] raises the error of the job.

#### Example
```basic
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
j.Wait()
Print j.Done
```
```output
True
```

#### See also
[[Job.Done]] · [[Job.Result]] · [[WaitAll]]

### Job.Result {#cls-job-result}

```syntax
*job*.Result
```

A read-only property of type *T*. It waits until the job has finished and returns its value: the [[Understanding]], the [[Transcript]], the [[Scene]], the record or the vector.

For a [[StartEmbed]] job the value is an array, and every read of `Result` returns the same array. `Dim a() As Single = j.Result` does not copy it: `a` and the next read are one array. A program that changes it, with `a(0) = 99` or `ReDim a(1)`, changes what the next read returns (`ReDim` without `Preserve` also empties the values). Copy the values into an array of your own, element by element, if you need to change them.

#### Errors
- [[rt92]] when no model is available, [[rt93]] when the engine failed and [[rt94]] when the job was cancelled. Every read raises the error again.

#### Example
```basic
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
Try
    Dim v() As Single = j.Result
    Print "vector " & UBound(v)
Catch e As RuntimeError
    Print "result " & e.Number & " " & AiReason()
End Try
```
```output
result 92 missing
```

#### See also
[[Job.Success]] · [[AiReason]] · [[Job.Done]]

### Job.Success {#cls-job-success}

```syntax
*job*.Success
```

A read-only `Boolean` property. It is False until the job is done. After that it is True when the job gave an answer: a record, at least one executed call, a text, or a vector.

#### Remarks
- It is False for a failed or cancelled job, and for an extraction that found no record.
- Reading it does not raise an error.

#### Example
```basic
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
Print j.Done & " " & j.Success
```
```output
True False
```

#### See also
[[Job.Done]] · [[Job.Result]]

### Job.Cancel {#cls-job-cancel}

```syntax
*job*.Cancel()
```

Cancels a queued job, which then ends with error 94 when its result is read. A running job is stopped, and its answer is dropped. A job that has finished is not changed.

#### Example
```basic no-run
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
j.Cancel()
Try
    Dim v() As Single = j.Result
Catch e As RuntimeError
    Print "result " & e.Number
End Try
```

#### See also
[[Job.Result]] · [[rt94]]

### Job.New {#cls-job-new}

```syntax
Dim *name* As New Job(Of T)()
```

The constructor. The `Start` functions create jobs, so a program rarely calls it. A job made with `New` is not connected to a host job: `Done` is True, `Success` is False and `Result` raises error [[rt5]].

#### Example
```basic
Dim none As New Job(Of Single())()
Print none.Done & " " & none.Success
```
```output
True False
```

#### See also
[[Job]] · [[Job.Done]]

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

## JsonCompact {#ref-jsoncompact}

{{signatures JsonCompact}}

Serializes JSON without indentation or extra spaces.

#### Parameters
- *document* — the document as a string.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonCompact("[ 2, 4 ]")
```
```output
[2,4]
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonCount {#ref-jsoncount}

{{signatures JsonCount}}

Counts array elements or object keys, returning 0 for other values.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.

#### Returns
An Integer.

#### Errors
Invalid input returns 0.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonCount("[3,4]", "")
```
```output
 2
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonError {#ref-jsonerror}

{{signatures JsonError}}

Returns a diagnostic for invalid JSON or an empty string on success.

#### Parameters
- *document* — the document as a string.

#### Returns
A String.

#### Errors
The diagnostic is returned as text.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonError("{")
```
```output
Invalid JSON
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonGet {#ref-jsonget}

{{signatures JsonGet}}

Reads text without quotes or returns other values as compact JSON.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonGet("[""red""]", "/0")
```
```output
red
```

#### See also
[[JsonValid]] · [[JsonSet]] · [[JsonQuote]]

## JsonHas {#ref-jsonhas}

{{signatures JsonHas}}

Returns 1 if the pointer exists, even for null, or 0 if missing.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.

#### Returns
An Integer.

#### Errors
Invalid input returns 0.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonHas("[null]", "/0")
```
```output
 1
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonKey {#ref-jsonkey}

{{signatures JsonKey}}

Reads a zero-based object key in Unicode code point order.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.
- *index* — a zero-based integer.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonKey("{""z"":1,""a"":2}", "", 0)
```
```output
a
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonPretty {#ref-jsonpretty}

{{signatures JsonPretty}}

Formats JSON with two spaces per level.

#### Parameters
- *document* — the document as a string.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonPretty("[1]")
```
```output
[
  1
]
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonQuote {#ref-jsonquote}

{{signatures JsonQuote}}

Quotes and escapes plain text as a JSON string.

#### Parameters
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonQuote("blue")
```
```output
"blue"
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]]

## JsonRemove {#ref-jsonremove}

{{signatures JsonRemove}}

Returns a copy without the selected object member or array element.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonRemove("[1,2]", "/0")
```
```output
[2]
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonSet {#ref-jsonset}

{{signatures JsonSet}}

Returns a copy with a JSON value set. Use /- to append to an array.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.
- *value* — a valid JSON fragment. Use [[JsonQuote]] for plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Intermediate containers must exist. Assign a final key to create a member, or use `/-` to append. The empty path replaces the root.

#### Example
```basic
Print JsonSet("[1]", "/-", "2")
```
```output
[1,2]
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonQuote]]

## JsonType {#ref-jsontype}

{{signatures JsonType}}

Returns object, array, string, number, boolean or null for a JSON Pointer.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonType("[true]", "/0")
```
```output
boolean
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonValid {#ref-jsonvalid}

{{signatures JsonValid}}

Returns 1 for valid JSON and 0 otherwise.

#### Parameters
- *document* — the document as a string.

#### Returns
An Integer.

#### Errors
Invalid input returns 0.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonValid("[]")
```
```output
 1
```

#### See also
[[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## JsonValue {#ref-jsonvalue}

{{signatures JsonValue}}

Extracts a JSON fragment, keeping string quotes.

#### Parameters
- *document* — the document as a string.
- *path* — a JSON Pointer or an empty string for the root.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Use [[JsonHas]] to distinguish a missing path from an empty string. Edits return a new string.

#### Example
```basic
Print JsonValue("[""red""]", "/0")
```
```output
"red"
```

#### See also
[[JsonValid]] · [[JsonGet]] · [[JsonSet]] · [[JsonQuote]]

## Join {#ref-join}

{{signatures Join}}

Combines a String array using a separator. For example, `Join(Split("a,b", ","), "-")` produces `a-b`.
