---
id: reference-w
title: Wait to Write
summary: The QB frame sync Wait, the While loop, its closing keyword Wend, the Width statement, the 3D world settings from WorldBloom to WorldSun and the QB statement Write, with their forms, rules and examples.
---

This part of the reference covers the frame sync `Wait` of QB mode, the `While … Wend` loop with its closing keyword `Wend`, the `Width` statement that
sets the size of the text screen, the settings of the 3D world from `WorldBloom` to `WorldSun`, and the `Write`
statement of QB mode. Each entry gives the form, the rules and an example.

## Wait {#ref-wait}

*Statement*

```syntax
Wait &H3DA, 8 [, *x*]
```

In QB mode, `WAIT &H3DA, 8` is the frame sync of QBasic demos. It shows the frame drawn so far and waits for the next
frame of the display, like [[Flip]]. Put one at the end of each frame of an animation.

#### Parameters
- *x* — optional. When bit 3 of *x* is set, as in `WAIT &H3DA, 8, 8`, the statement returns at once. QBasic programs
  pair that line with a plain `WAIT &H3DA, 8`, so the pair waits for one frame.

#### Errors
- Compile error [[WB4101]] for every other form of `WAIT`, which reads a hardware port in QBasic. The port must be
  written as `&H3DA` or `986`, and the mask as `8`.

#### Remarks
- Each `WAIT &H3DA, 8` counts as a frame, like `Flip`, so a headless run with a frame limit stops after that many.
- It also works in SCREEN 0, where it only waits.

#### Example
```basic graphics frames=30 title="A bar that grows in each frame"
'$DIALECT: QB
' Thirty frames: each one adds a piece to the bar, shows it and waits for the next frame
SCREEN 13
FOR f% = 1 TO 30
    LINE (f% * 10, 90)-(f% * 10 + 9, 110), 10, BF
    WAIT &H3DA, 8
NEXT f%
```

#### See also
[[Flip]] · [[Screen]] · [[WB4101]]

## WaitAll {#ref-waitall}

*Statement*

```syntax
WaitAll *thread1*, *thread2*, ...
```

Waits until every thread in the list has finished, failed or been cancelled. It does not raise the errors of the
threads. Use [[Thread.Result]] to read the values. `WaitAll` is a prelude procedure, so a program calls it without an
`Import`.

#### Parameters
- *thread1*, *thread2*, ... — thread handles of type [[ThreadBase]]. A `Nothing` entry is skipped.

#### Returns
Nothing.

#### Errors
- Runtime error [[rt81]] (Deadlock) when a thread can never finish. The Go interpreter reports it.

#### Example
```basic
Function SumTo(n As Long) As Long
    Dim s As Long = 0
    Dim i As Long
    For i = 1 To n
        s += i
    Next
    Return s
End Function
Dim w1 = Thread SumTo(10)
Dim w2 = Thread SumTo(20)
WaitAll w1, w2
Print "waitall " & w1.Done & " " & w2.Done & " " & w1.Result + w2.Result
```
```output
waitall True True 265
```

#### See also
[[WaitAny]] · [[ThreadBase.Wait]] · [[threads]]

## WaitAny {#ref-waitany}

*Function*

```syntax
WaitAny(*thread1*, *thread2*, ...) As Integer
```

Waits until one thread in the list has finished, failed or been cancelled. It returns the position of that thread in the
list, counted from 0. `WaitAny` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *thread1*, *thread2*, ... — thread handles of type [[ThreadBase]]. A `Nothing` entry is skipped.

#### Returns
An `Integer`: the 0-based position of the first thread that finished, or -1 when no entry is a thread.

#### Errors
- Runtime error [[rt81]] (Deadlock) when no thread can finish. The Go interpreter reports it.

#### Remarks
- When several threads finish at the same time, the one that `WaitAny` reports is not fixed.
- `WaitAny` does not raise the errors of the threads. Use [[Thread.Result]] to read the value.

#### Example
```basic
Function SumTo(n As Long) As Long
    Dim s As Long = 0
    Dim i As Long
    For i = 1 To n
        s += i
    Next
    Return s
End Function
Dim only = Thread SumTo(3)
Print "waitany " & WaitAny(only) & " " & only.Result
```
```output
waitany 0 6
```

#### See also
[[WaitAll]] · [[ThreadBase.Done]] · [[threads]]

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
- `Wend` and `End While` both close a `While` loop. `End While` is available in modern mode.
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

## When {#ref-when}

```syntax
Tool Sub *name*(*parameters*) When "*word*", "*word*", …
```

`When` gives a [[Tool]] its trigger words. They follow the parameter list, or the name when the Tool Sub has no parameters. The list holds one or more String literals, separated by commas.

#### Parameters
- *word* — a plain word or phrase, never a regular expression. It is a literal: no constant and no expression. After trimming it has 1 to 40 characters and is not blank. A Tool Sub has at most 24 words.

#### Returns
Nothing. The words are used by [[Understand]] when it offers the tools.

#### Errors
- WB2618 for a word that is not a literal of 1 to 40 characters, and for more than 24 words.
- WB2619 for `When` on a Sub that is not a Tool Sub.

#### Remarks
- **Matching** is case-insensitive and starts at a word start. It has no end anchor, so a stem matches its forms: `hol` matches `hole`, `holst` and also `Holz`. Write the full word where that matters.
- **Letters with capitals**, such as `ö`, match in both cases, so `öffne` also matches `Öffne`.
- **A match narrows the choice** to the tools whose words matched, and the model then has to make a call. The call goes ahead even when its confidence is low or its argument is weak. A match does not guarantee a call in every case, and a negated request such as `don't take it` is still withheld.
- **Choose words that one tool owns**: verbs or phrases. A noun that another tool needs makes the wrong tool match.
- **QB mode** has no `When`: the compiler reports WB4103.

#### Example
```basic no-run
' Opens a door or a box. Also: open, öffne, aufmachen.
Tool Sub Open(target As String) When "open", "öffne", "aufmachen"
    Print "open " & target
End Sub
```

#### See also
[[Tool]] · [[Understand]] · [[WB2618]] · [[WB2619]]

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
> QBasic uses `WHILE … WEND`. Modern WasBas also accepts `End While`.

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

## With {#ref-with}

*Statement or object initializer*

```syntax
With *expression*
    *statements*
End With

New *type* [(*arguments*)] With {.Name = *value* [, .Name = *value*]}
```

`With` evaluates the receiver once. Inside the block, a leading dot accesses a member of that receiver. Blocks may be nested. An object initializer assigns members in source order after construction.

#### Example
```basic
Class Box
    Public Value As Integer
End Class
Dim b As Box = New Box With {.Value = 3}
With b
    .Value += 2
End With
Print b.Value
```
```output
 5
```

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

## Word {#cls-word}

*Class*

```syntax
Dim *name* As Word
```

One recognised word of a [[Transcript]]: its text, its start and finish in seconds, and the probability that the engine gave it.

#### Remarks
- A program gets a `Word` only from the words of a [[Transcript]], which the prelude makes for [[Transcribe]] and [[StartTranscribe]].
- [[Word.Text]] is model output. See [[Transcript]] for how a program treats it.
- If a program declares its own class named `Word`, the program's class wins. A word of a transcript cannot be stored in a variable declared with that name: `Dim w As Word = t.Words.Item(0)` fails with WB2104, a type mismatch between two types of the same name. Reading the members of the words directly compiles, for example `t.Words.Item(0).Text` and `t.Words.Count`, and `Dim t As Transcript = Transcribe(snd)` still works. Give the own class another name.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
For Each w In t.Words
    Print w.Text & " from " & w.Start & " to " & w.Finish & " s"
Next
```

#### See also
[[Transcript]] · [[Transcript.Words]] · [[Transcribe]]

### Word.Text {#cls-word-text}

```syntax
*word*.Text
```

A `String`: the word with the spaces at both ends removed.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
If t.Words.Count > 0 Then Print t.Words.Item(0).Text
```

#### See also
[[Word]] · [[Word.Start]]

### Word.Start {#cls-word-start}

```syntax
*word*.Start
```

A `Double`: the time in seconds at which the word starts.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
If t.Words.Count > 0 Then Print "starts at " & t.Words.Item(0).Start
```

#### See also
[[Word.Finish]] · [[Transcribe]]

### Word.Finish {#cls-word-finish}

```syntax
*word*.Finish
```

A `Double`: the time in seconds at which the word ends. The name is `Finish` because `End` is a keyword.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
If t.Words.Count > 0 Then Print "ends at " & t.Words.Item(0).Finish
```

#### See also
[[Word.Start]] · [[Word]]

### Word.Probability {#cls-word-probability}

```syntax
*word*.Probability
```

A `Double`: the probability that the engine gave to the word. It is for display only. After a transcribe, [[AiConfidence]] is the mean of the probabilities of all words.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
If t.Words.Count > 0 Then Print "probability " & t.Words.Item(0).Probability
```

#### See also
[[Word]] · [[AiConfidence]]

## WorldBloom {#ref-worldbloom}

{{signatures WorldBloom}}

Makes the very bright parts of the picture glow into their surroundings.

#### Parameters
- *strength* — how strong the glow is, a `Double` of 0 or more. 0 switches bloom off, and 0.3 to 0.6 suits most
  scenes.
- *radius* — how far the glow spreads, from 0 to 1.
- *threshold* — the brightness above which parts glow, 0 or more.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *strength* or *threshold* is below 0, or *radius* is outside 0
  to 1.

#### Remarks
- Bloom starts off.
- Only the brightness above *threshold* glows, and each pixel adds at most 8 to the glow. So a sun disc gives a glow of
  limited size.
- Under [[WorldSun]], use a threshold of 1.5. With [[WorldSky]], or in a night scene, use 0.85 to 1.
- An emissive surface glows when its intensity times the brightness of its colour is about 1 above the threshold.
  White needs an intensity of 2.5 or more at a threshold of 1.5. See [[EntityEmissive]].
- Particles are never brighter than their colour, so they glow only with a threshold below 1.
- The threshold applies before [[WorldExposure]], so the exposure does not change what glows.
- Bloom needs half-float render targets. On a device without them, the picture has no bloom.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A night scene: a dark sky, a low threshold and a glowing lamp
WorldSky RGB(5, 8, 20), RGB(20, 25, 50), RGB(5, 5, 10)
WorldBloom 0.6, 0.5, 0.9
Dim lamp As Integer = CreateSphere()
EntityEmissive lamp, RGB(255, 200, 120), 3
Print "lamp " & lamp
```
```output
lamp 1
```

```basic runtime-error=5
' The radius runs from 0 to 1
WorldBloom 0.5, 1.5, 1
```

#### See also
[[EntityEmissive]] · [[WorldExposure]] · [[WorldSun]] · [[3d-look]]

## WorldClearColor {#ref-worldclearcolor}

{{signatures WorldClearColor}}

Sets the background colour of the 3D world.

#### Parameters
- *color* — the colour, for example from [[RGB]].

#### Remarks
- The background starts black. It shows wherever no shape is drawn, as long as there is no sky. [[WorldSky]] and
  [[WorldSun]] cover it.
- With fog, use the fog colour as the background colour too, so that far things fade into it.
- The interpreter and the Node model mode keep no world settings.

#### Example
```basic
' Deep space: a dark blue background without a sky
WorldClearColor RGB(5, 5, 20)
Dim cam As Integer = CreateCamera()
Print "space behind camera " & cam
```
```output
space behind camera 1
```

#### See also
[[WorldFog]] · [[WorldSky]] · [[3d-look]]

## WorldEnvironment {#ref-worldenvironment}

{{signatures WorldEnvironment}}

Sets how strongly the sky lights the world.

#### Parameters
- *intensity* — the strength of the sky light, a `Double` of 0 or more. It starts at 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *intensity* is below 0.

#### Remarks
- Only a sky from [[WorldSky]] or [[WorldSun]] lights the world. Without a sky, only the lights do.
- Metal surfaces mirror the sky, and other surfaces pick up its colour. 0 switches the sky light off, and the sky
  stays visible.
- The sky light needs half-float render targets. On a device without them, the sky does not light the world.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' A bright sky that lights the scene only half as strongly
WorldSky RGB(90, 140, 220), RGB(200, 210, 230), RGB(80, 70, 60)
WorldEnvironment 0.5
Print "sky light at half strength"
```
```output
sky light at half strength
```

```basic runtime-error=5
' The strength cannot be negative
WorldEnvironment -1
```

#### See also
[[WorldSky]] · [[WorldSun]] · [[EntityPBR]] · [[3d-look]]

## WorldExposure {#ref-worldexposure}

{{signatures WorldExposure}}

Sets the exposure of the tone mapping, which makes the whole picture brighter or darker.

#### Parameters
- *exposure* — a `Double` above 0. It starts at 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *exposure* is not above 0.

#### Remarks
- WasBas turns the light of the scene into screen colours with ACES filmic tone mapping. The exposure multiplies the
  light first: 2 makes the picture about one camera stop brighter, and 0.5 one stop darker.
- Keep 1 with [[WorldSun]] and a directional light of intensity 2.5 to 4.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' A moonlit scene, one stop brighter than normal
WorldExposure 2
Dim moon As Integer = CreateLight("directional", RGB(180, 200, 255), 0.5)
RotateEntity moon, -60, 40, 0
Print "exposure 2 for light " & moon
```
```output
exposure 2 for light 1
```

```basic runtime-error=5
' An exposure of 0 would make everything black
WorldExposure 0
```

#### See also
[[WorldBloom]] · [[WorldSun]] · [[3d-look]]

## WorldFog {#ref-worldfog}

{{signatures WorldFog}}

Fades the world into a colour between *near* and *far* metres from the camera.

#### Parameters
- *color* — the colour of the fog.
- *near* — the distance in metres where the fog starts, 0 or more.
- *far* — the distance in metres where everything is fog. It must be above *near*. 0 switches the fog off.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *near* is below 0, or *far* is above 0 but not above *near*.

#### Remarks
- `WorldFog` and [[WorldFogDensity]] replace each other. The world has one fog at most.
- The fog covers shapes, not the sky of [[WorldSky]] or [[WorldSun]]. Use the background colour of
  [[WorldClearColor]] or the horizon colour of the sky as the fog colour.
- Fog also hides how far the world reaches, so a smaller *far* lets [[CameraRange]] end earlier.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A misty valley: clear up to 20 m, all grey at 80 m, with a matching background
WorldClearColor RGB(170, 180, 190)
WorldFog RGB(170, 180, 190), 20, 80
Print "fog from 20 m to 80 m"
```
```output
fog from 20 m to 80 m
```

```basic runtime-error=5
' The far distance must be beyond the near one
WorldFog RGB(170, 180, 190), 50, 10
```

#### See also
[[WorldFogDensity]] · [[WorldClearColor]] · [[3d-look]]

## WorldFogDensity {#ref-worldfogdensity}

{{signatures WorldFogDensity}}

Fades the world into a colour with fog that thickens steadily with the distance.

#### Parameters
- *color* — the colour of the fog.
- *density* — how thick the fog is, a `Double` of 0 or more. 0 switches the fog off.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *density* is below 0.

#### Remarks
- At a distance of 1 / *density* metres, about two thirds of what you see is fog. At twice that distance, almost
  everything is fog. So a density of 0.04 hides most things beyond 50 m.
- `WorldFogDensity` and [[WorldFog]] replace each other. The world has one fog at most.
- The fog covers shapes, not the sky. Match the fog colour to the background or the horizon.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' Thick haze: about two thirds fog at 25 m, almost all at 50 m
WorldClearColor RGB(200, 190, 170)
WorldFogDensity RGB(200, 190, 170), 0.04
Print "haze with density 0.04"
```
```output
haze with density 0.04
```

```basic runtime-error=5
' The density cannot be negative
WorldFogDensity RGB(0, 0, 0), -0.1
```

#### See also
[[WorldFog]] · [[WorldClearColor]] · [[3d-look]]

## WorldShadows {#ref-worldshadows}

{{signatures WorldShadows}}

Turns shadows on or off for the whole world.

#### Parameters
- *on* — a `Boolean`: `True` turns shadows on.

#### Remarks
- Shadows start off. They need three things: `WorldShadows True`, a light with [[LightShadow]], and shapes that cast
  and receive shadows. New shapes do both, and [[EntityShadow]] changes that.
- A switch rebuilds every material of the scene, which takes a moment. Set it once at the start.
- The argument is a `Boolean`, so write `True` or `False`. A number such as 1 is compile error [[WB2011]].
- The interpreter and the Node model mode keep no world settings.

#### Example
```basic
' Shadows on for the world, then a spot light that casts them
WorldShadows True
Dim lamp As Integer = CreateLight("spot", RGB(255, 240, 220), 60)
PositionEntity lamp, 0, 5, 0
RotateEntity lamp, -90, 0, 0
LightShadow lamp, True, 1024, 10
Print "shadows from lamp " & lamp
```
```output
shadows from lamp 1
```

```basic error=WB2011
' The argument is a Boolean, so 1 is not allowed
WorldShadows 1
```

#### See also
[[LightShadow]] · [[EntityShadow]] · [[3d-look]]

## WorldSky {#ref-worldsky}

{{signatures WorldSky}}

Shows a gradient sky that runs from the *top* colour through the *horizon* colour to the *ground* colour.

#### Parameters
- *top* — the colour straight up.
- *horizon* — the colour at the horizon.
- *ground* — the colour below the horizon.

#### Remarks
- The sky surrounds the camera behind every shape, at any distance. Fog does not cover it.
- `WorldSky` and [[WorldSun]] replace each other.
- The sky lights the world too. [[WorldEnvironment]] sets how strongly.
- With `WorldSky`, use a bloom threshold of 0.85 to 1 in [[WorldBloom]].
- The interpreter and the Node model mode keep no world settings.

#### Example
```basic
' A clear day: deep blue above, pale at the horizon, brown below
WorldSky RGB(60, 110, 200), RGB(190, 210, 235), RGB(90, 75, 60)
WorldBloom 0.4, 0.4, 0.9
Print "day sky"
```
```output
day sky
```

#### See also
[[WorldSun]] · [[WorldEnvironment]] · [[WorldClearColor]] · [[3d-look]]

## WorldSun {#ref-worldsun}

{{signatures WorldSun}}

Shows a physical sky with the sun at *elevation* and *azimuth* degrees.

#### Parameters
- *elevation* — the height of the sun above the horizon, in degrees. A negative value puts it below the horizon.
- *azimuth* — the direction of the sun in degrees, clockwise from north (-Z) towards east (+X): 0 is north, 90 east,
  180 south and 270 west.
- *turbidity* — how hazy the air is, from 1 to 20. The default is 2.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *turbidity* is outside 1 to 20.

#### Remarks
- `WorldSun` and [[WorldSky]] replace each other.
- The sun sky lights the world softly, but the sun casts no light of its own. Pair it with a directional light of
  `RGB(255, 236, 210)` at intensity 3, turned by `RotateEntity light, -elevation, 180 - azimuth, 0`. Intensities from
  2.5 to 4 work. Keep [[WorldExposure]] at 1.
- WasBas scales this sky to a tenth of the brightness of three.js's sky, so that it matches WasBas lights. In a test
  scene with the sun at 10 degrees, the sky overhead had a brightness of 0.35 and the sun disc 3,370. So use a bloom
  threshold of 1.5 under `WorldSun`.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' Evening sun in the west-south-west, with its light and a glow around it
Dim elevation As Double = 15
Dim azimuth As Double = 250
WorldSun elevation, azimuth, 4
WorldExposure 1
WorldBloom 0.4, 0.5, 1.5
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -elevation, 180 - azimuth, 0
Print "light pitch " & CLng(EntityPitch(sun)) & ", yaw " & CLng(EntityYaw(sun))
```
```output
light pitch -15, yaw -70
```

```basic runtime-error=5
' The turbidity runs from 1 to 20
WorldSun 30, 90, 25
```

#### See also
[[WorldSky]] · [[CreateLight]] · [[WorldBloom]] · [[3d-look]]

## Write {#ref-write}

*Statement*

```syntax
Write [*item* [, *item*]...]
```

In QB mode, writes its items on one line, separated by commas. Strings are written in double quotes, and numbers
without the spaces that [[Print]] adds. `WRITE` with no item writes an empty line.

#### Parameters
- *item* — a number or a string.

#### Errors
- Compile error [[WB1010]] when `WRITE #n` has no comma after the number.

#### Remarks
- Numbers use the QB number text: 7 digits for a `SINGLE`, 16 for a `DOUBLE`, and no 0 before the point.
- `WRITE #n, ...` writes the same line to the file opened as number *n*, and `INPUT #n` reads the items back (see
  [[Open]]). `WRITE #n,` alone writes an empty line.

#### Example
```basic
'$DIALECT: QB
' WRITE separates items with commas, quotes strings and adds no spaces
a% = 5: b = -2.5: c$ = "hi"
WRITE a%, b, c$
WRITE "x", 1 / 4
```
```output
5,-2.5,"hi"
"x",.25
```

#### See also
[[Print]] · [[Str]] · [[Open]]
