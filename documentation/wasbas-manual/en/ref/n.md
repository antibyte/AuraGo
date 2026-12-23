---
id: reference-n
title: Narrate to Nothing
summary: Narrate text on the device, manage HTTP requests and WebSockets, create objects and control program flow.
---

The Narrate and Narrator entries speak text with the speech model on the device. For the network entries, each program run gets its own request handles. The first request asks for permission per method and destination origin for the rest of that run. Denial blocks further requests. Stopping releases the handles and permissions. The reference interpreter and Node host stay offline.

## Narrate {#ref-narrate}

{{signatures Narrate}}

Queues a line for the speech model and returns at once. Lines are heard in the order they were queued. The model runs where the program runs, so the text is not sent to a speech service.

#### Parameters
- *text* — 1 to 2,000 characters, counted as [[Len]] counts them.
- *voice* — a voice name such as `"Nele"` in any case, or a language code such as `"de"` for the first voice of that language. `""` picks the first voice of the list.
- *language* — the text rules: `"en"`, `"fr"`, `"de"`, `"es"` or `"pt"`. `""` uses the language of the voice.

#### Returns
None.

#### Errors
- [[rt5]] for an empty or too long text, or another language code.
- [[rt95]] when the speech model is not available.
- [[rt96]] when no voice fits *voice*.
- [[rt7]] when 16 lines are waiting.

#### Remarks
- The page may still be loading the model when the program starts. A line from that time waits. If the model or the voice then turns out to be missing, the line is dropped without an error, and later calls raise the error. Call [[NarratorWait]] first to get the error for the first line too.
- [[Speak]] uses the browser's own voices instead. [[StopNarrating]] stops the narration.

#### Example
```basic no-run
If NarratorWait() Then
    Narrate "Willkommen an Bord.", "Nele"
Else
    Print "Willkommen an Bord."
End If
```

#### See also
[[Narrating]] · [[NarrationLevel]] · [[SpeechSound]] · [[NarratorVoices]] · [[sound]]

## Narrating {#ref-narrating}

{{signatures Narrating}}

True while a line from [[Narrate]] is waiting or being heard.

#### Parameters
None.

#### Returns
A `Boolean`. Without the speech model it is False.

#### Errors
None.

#### Example
```basic no-run
Narrate "The gate opens."
Do While Narrating()
    Flip
Loop
Print "The gate is open."
```

#### See also
[[Narrate]] · [[NarrationLevel]] · [[StopNarrating]]

## NarrationLevel {#ref-narrationlevel}

{{signatures NarrationLevel}}

The loudness of the narration that is heard now, from 0 to 1. A mouth, a light or a meter can follow it.

#### Parameters
None.

#### Returns
A `Double` from 0 to 1. It is 0 between lines and without the speech model.

#### Errors
None.

#### Remarks
The value follows what comes out of the speakers, not what is being made, so a picture that uses it stays in time with the voice.

#### Example
```basic no-run
' A mouth that opens with the voice
Screen 320, 240
Narrate "Hello, traveller."
Do While Narrating()
    Cls RGB(20, 20, 40)
    Ellipse 160, 120, 40, 4 + 30 * NarrationLevel(), RGB(200, 60, 60)
    Flip
Loop
```

#### See also
[[Narrating]] · [[Narrate]] · [[SoundLevel]]

## NarratorLanguage {#ref-narratorlanguage}

{{signatures NarratorLanguage}}

Returns the language code of the voice at *index*: `"en"`, `"fr"`, `"de"`, `"es"` or `"pt"`.

#### Parameters
- *index* — position in the voice list, starting at 0.

#### Returns
A `String`, empty when there is no voice at *index*.

#### Errors
None.

#### Example
```basic
' Without the speech model there is no voice 0
Print "[" & NarratorLanguage(0) & "]"
```
```output
[]
```

#### See also
[[NarratorVoice]] · [[NarratorVoices]] · [[Narrate]]

## NarratorProgress {#ref-narratorprogress}

{{signatures NarratorProgress}}

How far the speech model and its voices have loaded, from 0 to 1.

#### Parameters
None.

#### Returns
A `Double` from 0 to 1. It is 0 without the speech model.

#### Errors
None.

#### Example
```basic
' Without the speech model the progress stays 0
Print "Speech model: " & Int(NarratorProgress() * 100) & " %"
```
```output
Speech model: 0 %
```

#### See also
[[NarratorReady]] · [[NarratorWait]]

## NarratorReady {#ref-narratorready}

{{signatures NarratorReady}}

True when the speech model and its voices are loaded. Unlike [[NarratorWait]] it does not wait.

#### Parameters
None.

#### Returns
A `Boolean`. Without the speech model it is False.

#### Errors
None.

#### Example
```basic
' Without the speech model the narrator is never ready
Print NarratorReady()
```
```output
False
```

#### See also
[[NarratorWait]] · [[NarratorProgress]]

## NarratorVoice {#ref-narratorvoice}

{{signatures NarratorVoice}}

Returns the name of the voice at *index*. The name can be passed as the *voice* argument of [[Narrate]] and [[SpeechSound]].

#### Parameters
- *index* — position in the voice list, starting at 0.

#### Returns
A `String`, empty when there is no voice at *index*.

#### Errors
None.

#### Example
```basic
' Without the speech model there is no voice 0
Print "[" & NarratorVoice(0) & "]"
```
```output
[]
```

#### See also
[[NarratorVoices]] · [[NarratorLanguage]] · [[Narrate]]

## NarratorVoices {#ref-narratorvoices}

{{signatures NarratorVoices}}

Returns the number of voices this run can use. The voices are numbered from 0, in the order of the catalogue.

#### Parameters
None.

#### Returns
An `Integer`. It is 0 until the voices are loaded, and without the speech model.

#### Errors
None.

#### Example
```basic
' Lists the voices; the handbook runs without the speech model
Dim n As Integer = NarratorVoices()
Dim i As Integer
For i = 0 To n - 1
    Print NarratorVoice(i) & " (" & NarratorLanguage(i) & ")"
Next
Print n & " voices"
```
```output
0 voices
```

#### See also
[[NarratorVoice]] · [[NarratorLanguage]] · [[NarratorWait]]

## NarratorWait {#ref-narratorwait}

{{signatures NarratorWait}}

Waits until the speech model and its voices are loaded. It returns True when narration can start and False when the speech model is not available. Without the model it returns False at once.

#### Parameters
None.

#### Returns
A `Boolean`: True when the speech model is ready.

#### Errors
None. After False, [[Narrate]] and [[SpeechSound]] raise [[rt95]].

#### Remarks
[[NarratorReady]] checks without waiting, and [[NarratorProgress]] reports how far the loading has come.

#### Example
```basic
' Without the speech model the text is printed instead
If NarratorWait() Then
    Narrate "Welcome aboard."
Else
    Print "Welcome aboard."
End If
```
```output
Welcome aboard.
```

#### See also
[[Narrate]] · [[NarratorReady]] · [[rt95]]

## NetClose {#ref-netclose}

{{signatures NetClose}}

Cancels a request or closes a socket and releases its handle.

#### Parameters
- *handle* — the integer returned when starting the operation.

#### Returns
None.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The example output is for the offline interpreter. In the browser yield with [[Sleep]] or [[Flip]] and check [[NetState]] before reading results.

#### Example
```basic
NetClose 0
Print NetState(1)
```
```output
closed
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[SocketOpen]]

## NetError {#ref-neterror}

{{signatures NetError}}

Reads the last transport error or an empty string.

#### Parameters
- *handle* — the integer returned when starting the operation.

#### Returns
A String.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The example output is for the offline interpreter. In the browser yield with [[Sleep]] or [[Flip]] and check [[NetState]] before reading results.

#### Example
```basic
Print NetError(0)
```
```output
Network unavailable
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetClose]] · [[SocketOpen]]

## NetState {#ref-netstate}

{{signatures NetState}}

Reads pending, done, open, closed, error or offline.

#### Parameters
- *handle* — the integer returned when starting the operation.

#### Returns
A String.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
HTTP finishes with `done` even for status 404. Check [[HttpStatus]]. A socket changes from `pending` to `open` before it can send. Zero means offline or all 16 handles in use. Release completed operations with [[NetClose]].

#### Example
```basic
Print NetState(0)
```
```output
offline
```

#### See also
[[HttpRequest]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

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

## Namespace {#ref-namespace}

*Keyword*

`Namespace Name ... End Namespace` groups declarations under a name. Use the name as a qualifier, for example `Model.Point`. Nest blocks or use `Namespace Model.Geometry`. An import can give the inner scope another name with `Import G = Model.Geometry`.

```basic
Namespace Model
    Public Class Point
        Public X As Integer
    End Class
End Namespace
Dim p As New Model.Point
p.X = 3
Print p.X
```
