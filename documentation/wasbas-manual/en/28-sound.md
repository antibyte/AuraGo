---
id: sound
title: Sound
summary: Play synth notes, shape effects, load MIDI, MOD and Bfxr, speak with browser voices and animate a picture with sound.
---

Give each event a sound the player can recognize. A bouncing ball can strike a drum, a pickup can ring like a
bell and a pilot can speak a line of dialogue. Start with `Beep` or `Sound` for a simple tone. Use the synthesizer
for chords and instruments, or load a recording, game effect or complete score from the project.

Sound does not change the picture, so the examples here show their effect in two ways. Some draw while they play, and some print
the number of tones they queue. The handbook runs its examples without a speaker, and it has no sound files of its own, so the
examples that load a file are shown without a run.

## Tones with Beep and Sound

The simplest sound is a tone, a note with one pitch that lasts for a time. `Sound` plays a tone of any pitch in the audible
range, and `Beep` plays a standard beep:

```syntax
Sound *freq*, *ms* [, *wave*]
Beep
```

*freq* is the pitch in hertz (Hz). A tone that is not silence needs a pitch from 20 to 20000 Hz. A *freq* of 0 is a rest: the
program waits the time in *ms* without a sound. *ms* is the length of the tone in milliseconds and must be from 1 to 10000.
*wave* chooses the shape of the sound and is optional. It defaults to 0.

| Wave | Shape | Sound |
|---|---|---|
| 0 | square | hard and buzzing, the default |
| 1 | triangle | soft and hollow |
| 2 | sine | pure and smooth |
| 3 | sawtooth | bright and rough |

`Beep` takes no arguments. It queues one square tone of 800 Hz that lasts 250 milliseconds, which is the same as `Sound 800, 250`.

`Sound` and `Beep` do not wait. Each call adds its tone to a queue. The first tone starts at once, and every later tone starts when
the tone before it has ended. The program goes on with its next statement while the tones play. A program can queue a melody
in a few lines and then go on drawing:

```basic title="A short melody of tones"
' Queue five tones and a rest; the program does not wait for them
Sound 523, 120, 1
Sound 659, 120, 1
Sound 784, 120, 1
Sound 0, 60
Sound 1046, 360, 2
Print "five tones queued"
```
```output
five tones queued
```

The tones play in the order they were queued, one after another. Each program starts with an empty queue.

Tones suit a game loop well, because a queued tone does not hold up the frame. The next example turns a bouncing ball into a
small instrument. It calls `Beep` at the side walls and `Sound` at the floor and ceiling, so each kind of bounce has its own note:

```basic graphics frames=90 title="A ball that makes a sound at every wall"
' The ball bounces between the walls; side walls beep, top and bottom ring
Screen 320, 180
Dim x As Double = 60
Dim y As Double = 60
Dim dx As Double = 3
Dim dy As Double = 2
Dim frame As Integer
For frame = 1 To 90
    x += dx
    y += dy
    If x < 8 Or x > 312 Then
        dx = -dx
        Beep
    End If
    If y < 8 Or y > 172 Then
        dy = -dy
        Sound 440, 80, 2
    End If
    Cls RGB(12, 16, 28)
    Circle x, y, 8, RGB(255, 220, 90)
    Flip
Next
```

The picture shows the ball after frame 90. The sound cannot be seen in a picture, so the handbook does not compare it. In the IDE
the tones play while the ball bounces.

> [!NOTE]
> A browser can hold back sound until the user has pressed a key or clicked in the window of the program. The IDE then reports
> that the audio is blocked, and the first key press or click starts it. Your program does not need to do anything for this.

> [!WARNING]
> `Beep` and `Sound` are not the same as `PlaySound`. A tone is made from a pitch and a time, so it needs no handle and no
> `FreeSound`. Use a handle for recorded sounds, Bfxr effects and songs.

## Sound effects from the project

A tone sounds the same every time, but a sound effect can be a recorded voice, a splash or an engine. The file of a sound
effect lives in the assets folder of the project, as a picture does for [[images]]. You load it with `LoadSound`:

```syntax
*handle* = LoadSound(*path*)
```

*path* is a string that begins with `"assets/"`, followed by the file name, as for `LoadImage`. A subfolder is allowed, as in
`"assets/effects/splash.wav"`. Each part of the path may contain only letters, digits, the underscore, the space, the period and
the hyphen. A part must start with a letter, a digit or an underscore, and it must not end with a period or a space. The whole
path can be at most 240 characters long.

`LoadSound` returns a handle, an `Integer` that names the loaded sound. Every later command for the sound takes that handle. The
first sound that a run loads gets handle 1, the next one handle 2, and so on. A handle number is never used again in the same run,
even after `FreeSound`.

`LoadSound` waits while the file is fetched from the project and decoded, and the wait ends after 30 seconds at the latest. A
file that is missing, cannot be decoded, or is longer than 120 seconds gives runtime error 53, which is [[rt53|File not found]].
A path that is not valid gives runtime error 52, which is [[rt52|Bad file name or number]]. The handbook has no sound file in its
assets folder, so the examples that load a file are not run. The example below is the call that a real project makes:

```basic no-run title="Loading and playing an effect"
' splash.wav lives in the assets folder of the project
Dim splash As Integer
splash = LoadSound("assets/splash.wav")
PlaySound splash
```

A program that uses an effect many times should load it once, at the start, and keep the handle for the rest of the run.

## Playing and stopping sound effects

`PlaySound` plays a loaded sound once. It takes the handle and three optional settings:

```syntax
PlaySound *handle* [, *volume*] [, *pan*] [, *pitch*]
```

| Argument | Default | Range | Effect |
|---|---|---|---|
| *handle* | none | a live handle | the sound to play |
| *volume* | 1 | 0 to 4 | 0 is silent, 1 is the file's own loudness, and 4 is four times as loud |
| *pan* | 0 | -1 to 1 | -1 plays only on the left, 0 in the middle and 1 only on the right |
| *pitch* | 1 | 0.25 to 4 | 1 is the file's own speed, 2 plays an octave higher and twice as fast, 0.5 an octave lower |

A setting outside its range does not stop the program. `PlaySound` limits it to the nearest value of the range, so a volume of 9
plays at 4. A *handle* that does not name a live sound is different: it raises runtime error 5 ([[rt5|Illegal function call]]).

Each `PlaySound` starts a new voice of the sound. Up to 32 voices play at the same time. When a 33rd sound starts, the oldest
voice stops to make room. A voice ends by itself when the file has played to its end.

`StopSound` stops every voice of one sound at once, and the handle stays valid. `FreeSound` stops the sound and then releases
it. The handle becomes invalid, and every later use of it raises runtime error 5. Sound effects that the program no longer needs
should be freed, for example when a level with its own sounds ends:

```basic no-run title="Stopping and freeing an effect"
' Play a loop of engine noise, stop it, then free the sound for good
Dim engine As Integer
engine = LoadSound("assets/engine.wav")
LoopSound engine, 0.8, 0, 1
Sleep 1000
StopSound engine
FreeSound engine
Print "engine freed"
```

`FreeSound` releases only the handle and its sound. It does not touch tones. `Beep` and `Sound` never need a `FreeSound`.

> [!QBASIC]
> QBasic has `SOUND freq, duration` and `BEEP`. WasBas has the same two ideas as `Sound` and `Beep`, but a tone is queued, and
> the program goes on at once. `LoadSound` and `PlaySound` have no QBasic counterpart.

## Build a playable instrument

Open *Velvet Keys*. Hold A, D and G together, then press 2 and play the chord again. Press E to remove the
echo. The bright trails you hear come from an effect on channel 1. The accompaniment uses its own channels.

[[SynthPatch]] chooses an instrument on one of 16 channels. [[SynthNote]] starts a note without waiting for
the previous note. Pitch 60 is middle C, 69 is concert A at 440 Hz, and a difference of 12 is an octave.
The next example plays three notes 90 milliseconds apart. Listen for the last echo after the chord ends.

```basic title="Strum a chord"
SynthPatch 1, "epiano"
SynthEnvelope 1, 8, 320, 0.4, 500
SynthFilter 1, "lowpass", 3600, 0.8
SynthEffect 1, "delay", 0.32, 270
SynthNote 1, 60, 810, 0.8, -0.5
SynthNote 1, 63, 720, 0.7, 0, 90
SynthNote 1, 67, 630, 0.7, 0.5, 180
Print "C minor"
```
```output
C minor
```

Try a different instrument. The patch also chooses a starting envelope and filter, so change it first.

| Family | Patch names |
|---|---|
| Oscillators | sine, triangle, saw, square, noise |
| Keys and percussion | piano, epiano, organ, pluck, bell, mallet, glass |
| Sustained instruments | bass, lead, brass, strings, pad, choir, flute |
| Drums | kick, snare, hat, clap, tom, cymbal |

[[SynthEnvelope]] sets the attack time, decay time, sustain level and release time. All times are in
milliseconds. Only the sustain level is a fraction from 0 to 1. For a held key use a duration of 0.
Call [[SynthStop]] on key release. It accepts a channel and pitch, just a channel, or no arguments to
release every live note. A drum always ends by itself. A 49th live voice replaces the oldest.

[[SynthFilter]] changes the tone of new notes. Choose lowpass, highpass, bandpass, notch, allpass or off.
Set the cutoff in Hz and optionally the resonance. For a soft bass, try a saw with a lowpass at 700 Hz.

## Mix effects

[[SynthEffect]] takes a channel, effect name, amount from 0 to 1 and an optional rate. Set several
effects in order. Change an existing effect by using its name again or remove it with amount 0.
Use channel 0 for the master mix. It includes samples, songs, game sounds and the live synth.
Start with a small amount and raise it slowly. A rate of 0 selects the effect's default.

| Effect | What to listen for | Rate |
|---|---|---|
| delay | Repeating echoes | Delay in ms, up to 2000 |
| reverb | Room reflections | Pre-delay in ms, up to 1000 |
| chorus, flanger, phaser | A moving layer or sweeping notches | Speed in Hz, up to 20 |
| tremolo, autopan | Pulsing volume or movement between speakers | Speed in Hz |
| ring | Metallic side tones | Oscillator frequency in Hz |
| drive, crush | Distortion or stepped amplitude | Amount only |
| lowpass, highpass | Less treble or less bass | Cutoff in Hz, or derive it from amount |

```basic title="Bass and drums"
SynthPatch 1, "bass"
SynthPatch 2, "kick"
SynthEffect 1, "drive", 0.18
SynthEffect 0, "reverb", 0.12
Dim stepNo As Integer
For stepNo = 0 To 3
    SynthNote 2, 35, 200, 0.7, 0, stepNo * 500
    SynthNote 1, 36 + (stepNo Mod 2) * 7, 210, 0.6, 0, stepNo * 500 + 250
Next
Print "four beats"
```
```output
four beats
```

## Play MIDI and Amiga music

Open *Night Train* and play along with A to K. [[LoadMidi]] reads Standard MIDI Files of type 0 or 1
with one or several tracks. The player follows tempo changes and maps program numbers to families of
synth sounds. Each song has its own instruments. Channel 10 plays percussion. To play a MIDI message
on the live synth yourself, use [[MidiMessage]]. It sends no data to physical devices.

```basic title="Electric piano by MIDI"
MidiMessage &HC0, 4
MidiMessage &H90, 60, 100
Sleep 400
MidiMessage &H80, 60, 0
Print "note off"
```
```output
note off
```

Open *Copper Tide*. [[LoadMod]] plays the samples and patterns in an Amiga MOD. [[ModOrder]] counts
positions in the song's pattern list, and [[ModRow]] counts rows within the current pattern. Both start
at zero and return -1 while stopped. Watch the moving bar or press Space to change the master effects.

```basic no-run title="Follow the tracker in Copper Tide"
Dim song As Integer = LoadMod("assets/copper-bars.mod")
LoopSound song, 0.6
Dim i As Integer
For i = 1 To 20
    Print ModOrder(song), ModRow(song)
    Sleep 100
Next
FreeSound song
```

Try replacing the first line with `Dim song As Integer = LoadMidi("assets/night-train.mid")` in
*Night Train*. In place of the two tracker queries, print [[SoundPosition]] and [[SoundDuration]] with
`song` as their argument. Both measure seconds. Pitch doubles as playback speed. [[SoundPlaying]]
tells you whether a voice is still active. At most four MIDI or MOD players can share the 32 playback
slots. Starting a fifth song stops the oldest song.

## Make game effects with Bfxr

In *Arcade FX*, click the left and right ends of a pad to change its pitch. The first eleven pads use
[[Bfxr]] presets. The last uses [[LoadBfxr]] with a single patch. Save the Bfxr synth's JSON export from
bfxr.net as `assets/comet.bfxr`. You can also save a compact `Bfxr` string or a complete `?sfx=` share
link as the file's contents. WasBas reads the parameters locally. It never follows the link.
For a mix of several sounds, export a WAV and use [[LoadSound]].

```basic title="Two pickups with one handle"
Dim pickup As Integer = Bfxr("coin")
PlaySound pickup, 0.6, -0.6
Sleep 150
PlaySound pickup, 0.6, 0.6, 1.5
Print "two pickups"
```
```output
two pickups
```

Choose coin, jump, powerup, laser, boom, hurt, select, drop, spark, bounce, warp or chime.
Keep the handle for the level and call [[FreeSound]] after the final sound has finished.

## Give characters a voice

Open *Voice Link*. Press Space to hear a transmission, L to switch between German and English, V to
cycle through local voices and X to stop. Use the captions if the browser has no local speech service.
Click inside the running program before triggering speech. A browser may block automatic speech.

```basic no-run title="A bilingual announcement"
Print "Willkommen an Bord!"
Speak "Willkommen an Bord!", "de-DE", 0.95, 1.1, 0.85
Speak "Welcome aboard!", "en-US"
Do While Speaking()
    Sleep 50
Loop
```

[[Speak]] accepts text, a language or voice name, speed, pitch and volume. It returns immediately.
[[Speaking]] stays true while a line is playing or waiting. [[StopSpeech]] interrupts the speaker and
clears the queue. [[SpeechVoice]] lists local voice names starting at 0. An empty string marks the end
or a list that has yet to load. If a language is unavailable, the browser may use another local voice.
Keep subtitles visible. Speech plays separately from the Web Audio mix, so effects and SoundLevel do
not affect or measure it. The headless interpreter and test player remain silent.

## On-device speech (Phonon)

Open *Puppet Studio* in the examples gallery. Captain Brinewhistle tells a short tale: press 1 to 5 to hear it
in another language, V to change the voice and Space to tell it again. Without a speech model the tale runs as a
silent rehearsal with subtitles, so the demo works everywhere.

[[Speak]] uses the voices of the browser. [[Narrate]] uses a different engine: a speech model that runs on
the device and is installed on the AuraGo server. [[Narrate]] speaks a line while the program keeps running,
and [[SpeechSound]] turns a text into a sound that you can play like any other sound. The speech only
talks. It does not listen. The browser fetches the model files from the AuraGo server, not from the
internet, and the program downloads nothing else for them.

The speech covers five languages: English, French, German, Spanish and Portuguese. The bundled model comes
with ten voices. Each voice has a name and a language, and [[NarratorVoices]] gives their number. [[NarratorVoice]]
returns the name of each one. Leave
the voice empty to use the first voice of the list.

> [!NOTE]
> The speech model is Phonon by Gradium, under CC BY-NC 4.0. It is for non-commercial use only. Non-commercial means
> that the model may be used only for purposes that are not commercial: selling an exported program with speech, or
> using it in a product or service that earns money, is outside that. Giving a program away for free is not a sale,
> but whether that counts as non-commercial depends on its purpose, and you are responsible for that use. The credit
> line and the Licences button must stay in the program, because the licence requires the credit. An exported program
> with speech contains the model and its voices, which makes the single HTML file roughly 110 MB larger. A program
> without speech is not affected.

The loop below prints each voice of the run with its language. [[NarratorVoices]] gives the number of voices, and
[[NarratorVoice]] and [[NarratorLanguage]] read them by their index.

```basic no-run title="List the voices of the run"
' Print each voice with its language
Dim i As Integer
For i = 0 To NarratorVoices() - 1
    Print NarratorVoice(i) & " (" & NarratorLanguage(i) & ")"
Next
```

Before the first line, check that the model is ready. [[NarratorWait]] waits while the model loads, and it
returns False when there is no model. Without a model it returns False at once, so the program shows the
text instead:

```basic title="Narrate when the model is ready"
If NarratorWait() Then
    Narrate "Welcome aboard."
Else
    Print "Welcome aboard."
End If
```
```output
Welcome aboard.
```

[[Narrate]] takes the text, a voice name and a language. A line of up to 2000 characters is accepted, and an
empty text raises runtime error 5. The call returns at once, and the lines queue up behind one another. The
queue holds 16 lines in the browser. A `Narrate` call that finds 16 lines already waiting stops the program with
runtime error 7 ([[rt7]]), and a `Try` block does not catch it. Wait in a `Do While Narrating()` loop before the
next line, or keep the queue short. Use [[Narrating]] to see whether a line is still playing, and [[StopNarrating]]
to stop it and clear the queue. [[NarrationLevel]] follows the loudness of the voice, so a picture can move with
the speech. When [[NarratorWait]] returns False, [[Narrate]] raises runtime error 95 at once, in the browser and in
the Go interpreter alike. The one exception is a line that is queued while the model is still loading: if the load
then fails, or the voice is not in the list, that line is dropped without an error, and later calls raise 95 (or 96
for a voice). Call [[NarratorWait]] first, so that the first line raises the error too.

```basic no-run title="Narrate in a named voice"
Narrate "Willkommen an Bord.", "Nele"
Do While Narrating()
    Flip
Loop
Print "Speech finished."
```

A picture can follow the voice. [[NarrationLevel]] gives the loudness that is heard at that moment, from 0 to 1, so
this bar grows and shrinks with the speech. Call [[NarratorWait]] first, as in the examples above.

```basic no-run title="A level bar that follows the voice"
Screen 320, 180
Dim level As Double
Narrate "Willkommen an Bord.", "Nele"
Do While Narrating()
    level = NarrationLevel()
    Cls RGB(12, 16, 28)
    Rect 40, 80, 240 * level, 20, RGB(255, 170, 60)
    Flip
Loop
```

[[SpeechSound]] makes the whole text into a sound and waits until the sound is ready. The program stops at that line
until the sound is made, and no frames are drawn meanwhile, so make the sounds before the action starts. The handle
works with [[PlaySound]], [[LoopSound]] and [[EmitSound]], just like a handle from [[LoadSound]]. The same text, voice
and language always give the same sound. A sound is limited to 120 seconds, and a sound that is too long raises
runtime error 5.

```basic no-run title="A door sound made from text"
Dim door As Integer = SpeechSound("Door open.", "Anton")
PlaySound door
```

The speech functions raise runtime error 95 when the model cannot run, and runtime error 96 when the voice
does not fit any voice in the list. The explanations are in [[rt95]] and [[rt96]].

## Make light move with sound

Open *PULSE 128* in the examples gallery. Choose *Release* and click in the running picture to let the browser
play the soundtrack. Listen for the bass while you watch the ring breathe. Press M to turn the music off.
Now switch on the microphone in the toolbar and speak a few words. Your voice moves the filaments even with
the music off. Use headphones to keep the music out of the microphone.

```syntax
LoopSound *handle* [, *volume*] [, *pan*] [, *pitch*]
SoundLevel([*band*])
MicLevel([*band*])
```

Call [[LoopSound]] once before the drawing loop. It repeats the whole file at the audio device's own pace.
Calling it every frame would start a new voice each time. Use [[StopSound]] when you want to keep the handle
for later. [[FreeSound]] also releases it. Ending a run stops all loops.

[[SoundLevel]] reads the program's audio mix. [[MicLevel]] reads the microphone separately. Both return a
`Double`. An active meter gives a value from 0 to 1. Omit *band* for the overall level.

| Band | What it measures | Try it on |
|---|---|---|
| 0 | Root mean square amplitude | Size or brightness |
| 1 | Strongest frequency bin below 250 Hz | Bass drum |
| 2 | Strongest bin from 250 Hz to below 2500 Hz | Voice |
| 3 | Strongest bin at 2500 Hz and above | Cymbals |

The frequency meters use a smoothed logarithmic scale. A quiet voice may give a low overall level and a
much higher reading in band 2. Multiply the overall value and limit it with `Min` to make small changes visible.

```basic no-run title="A voice or music drives a ring"
' Open this example in a copy of PULSE 128 for the music file.
Screen 640, 360
Dim track As Integer = LoadSound("assets/nova.wav")
Dim level, radius As Double
LoopSound track, 0.65
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    level = MicLevel()
    If level < 0 Then level = SoundLevel()
    radius += (30 + 120 * Min(1.0, level * 8) - radius) * 0.2
    Cls RGB(3, 5, 14)
    LineWidth 4
    Circle 320, 180, radius, RGB(90, 235, 220), False
    Flip
Loop
FreeSound track
```

The microphone starts off. A program cannot request permission. Click the microphone button yourself
and allow access in the browser. The desktop sends four levels at most 25 times per second. It never sends
the recording or plays the microphone through your speakers. The program can use or save the numbers.
Click again to stop sharing. Hiding the browser tab or ending the run also ends sharing. An unavailable
microphone returns −1, so you can always offer a fallback.

In *PULSE 128*, drag to rotate, use 1 to 4 to change scenes and press Space for an impulse. H hides the
display. T raises the load from 1,048,576 to 8,388,608 iterations per picture. [[SIMDActive]] tells you
whether the compiler used vector instructions. Esc ends the show.

## Common mistakes

### A tone outside the audible range

A tone with a pitch that is neither 0 nor between 20 and 20000 Hz is refused. The program stops with runtime error 5 at the
`Sound` line, and no tone is queued:

```basic runtime-error=5 title="A pitch too low to hear"
' Mistake: 10 Hz is below the lowest pitch of 20 Hz
Sound 10, 500
Print "not reached"
```

Use a pitch from 20 to 20000 Hz, or 0 for a rest.

### A tone with no length

The length of a tone must be from 1 to 10000 milliseconds. A length of 0 is refused, and runtime error 5 stops the program:

```basic runtime-error=5 title="A tone with no length"
' Mistake: a tone must last at least 1 millisecond
Sound 440, 0
Print "not reached"
```

### A sound file outside the assets folder

A path for `LoadSound` must begin with `"assets/"`. A file name without that folder is not a valid path, and the call raises
runtime error 52:

```basic runtime-error=52 title="A sound path outside the assets folder"
' Mistake: the path must begin with assets/
Dim bang As Integer
bang = LoadSound("bang.wav")
```

Write the path as `"assets/bang.wav"`, and keep the file in the assets folder of the project.

### A sound file that is not in the project

When the file does not exist, `LoadSound` raises runtime error 53, and the program stops at that line:

```basic runtime-error=53 title="A sound that is not in the project"
' The project has no file named bang.wav, so loading it fails
Dim bang As Integer
bang = LoadSound("assets/bang.wav")
Print "loaded " & bang
```

Check the spelling of the file name, including upper and lower case, against the file in the assets folder.

### Playing a handle that was never loaded

A sound handle must come from a successful sound load or a Bfxr preset. The number 0 never names a sound, so `PlaySound` with a handle of 0
raises runtime error 5:

```basic runtime-error=5 title="A handle that names no sound"
' Mistake: no LoadSound has returned the handle 0
Dim effect As Integer
PlaySound effect
Print "not reached"
```

Keep the handle that `LoadSound` returns, and pass that variable to every command for the sound.

### Speaking without checking the model

When no model can run, [[Narrate]] and [[SpeechSound]] raise runtime error 95 at once. A program that checks
[[NarratorWait]] first shows the text instead, and this one does not:

```basic runtime-error=95 title="A line without a speech model"
' Mistake: no check of the speech model before the first line
Narrate "Welcome aboard."
Print "not reached"
```

Call [[NarratorWait]] before the first line, and show the text when it returns False.

### A voice that is not in the list

A voice name that matches no voice raises runtime error 96 once the model is ready. [[NarratorVoices]] gives
the number of voices, and [[NarratorVoice]] returns the name of each one. Or pass a language code such as `"fr"`:

```basic no-run title="A voice name that is not in the list"
Narrate "Hello.", "Nobody"
```

Use a name from the list, a language code, or an empty string for the first voice.

## Summary

- `Sound freq, ms [, wave]` queues a tone. The frequency is 0 (a rest) or 20 to 20000 Hz, the length 1 to 10000 ms and the wave 0 to 3.
- `Beep` queues a square tone of 800 Hz for 250 ms. Tones queue behind one another, and the program does not wait for them.
- `LoadSound("assets/name.wav")` loads a sound from the project and returns its handle. A bad path gives runtime error 52, and a missing file gives 53.
- `PlaySound handle [, volume] [, pan] [, pitch]` plays a sound once. Volume is 0 to 4, pan -1 to 1 and pitch 0.25 to 4, and values outside a range are limited to it.
- Up to 32 voices of sound play at the same time. A 33rd sound stops the oldest voice.
- `StopSound handle` stops every voice of a sound and keeps the handle. `FreeSound handle` stops the sound and makes the handle invalid.
- A handle that names no live sound raises runtime error 5.
- `Narrate text [, voice] [, language]` speaks a line with the on-device speech model. It returns at once, and the lines queue up.
- `SpeechSound(text [, voice] [, language])` returns a sound handle for `PlaySound`. A sound is limited to 120 seconds.
- `NarratorWait()` returns True when the speech model is ready and False when there is no model. Check it before the first line.
- `Narrating()`, `StopNarrating`, `NarrationLevel()` and `NarratorProgress()` show and control the speech.
- Without a model, `Narrate` and `SpeechSound` raise runtime error 95. A voice that is not in the list raises runtime error 96.

## Exercises

1. Queue the notes of a C major scale, 262, 294, 330, 349, 392, 440, 494 and 523 Hz, 150 milliseconds each, with `For Each`. Print how many notes you queued.
2. Make a bar slide from left to right across a 320-pixel screen and back. Queue a `Sound 330, 50` each time the bar turns at a side.
3. Queue ten alternating tones of 300 and 600 Hz, 100 milliseconds each, with wave 3, to make an alarm. Print "alarm queued" at the end.
4. Write a program that plays a tone with a pitch of 20000 Hz and a second tone with a pitch of 20001 Hz. Which tone raises runtime error 5, and why?

## Solutions

### Exercise 1

`For Each` visits the notes of the array in order, and the count is the number of elements:

```basic title="Solution 1: a scale of tones"
' Queue a C major scale, one note after another
Dim notes() As Double = {262, 294, 330, 349, 392, 440, 494, 523}
Dim note As Double
Dim count As Integer
For Each note In notes
    Sound note, 150
    count += 1
Next
Print "queued " & count & " notes"
```
```output
queued 8 notes
```

### Exercise 2

The bar turns when its next position would pass an edge, and a tone is queued at each turn:

```basic graphics frames=120 title="Solution 2: a bar that sounds at its turns"
' The bar bounces between the sides; each turn queues a short tone
Screen 320, 120
Dim x As Integer = 0
Dim dx As Integer = 4
Dim frame As Integer
For frame = 1 To 120
    If x + dx > 280 Or x + dx < 0 Then
        dx = -dx
        Sound 330, 50
    End If
    x += dx
    Cls RGB(12, 16, 28)
    Rect x, 50, 40, 20, RGB(255, 170, 60)
    Flip
Next
```

### Exercise 3

The alarm alternates the two pitches with a loop of ten passes, and the wave 3 gives it a rough sound:

```basic title="Solution 3: an alarm"
' Ten tones that alternate between two pitches
Dim i As Integer
For i = 1 To 10
    If i Mod 2 = 1 Then
        Sound 300, 100, 3
    Else
        Sound 600, 100, 3
    End If
Next
Print "alarm queued"
```
```output
alarm queued
```

### Exercise 4

The pitch 20000 Hz is the highest allowed value, so the first tone is queued. The pitch 20001 Hz is above the range, and the second
tone raises runtime error 5 at its `Sound` line. The program stops there, so the first tone plays and the second one never starts:

```basic runtime-error=5 title="Solution 4: the range of pitches"
' 20000 Hz is the highest pitch; 20001 Hz is outside the range
Sound 20000, 100
Sound 20001, 100
```
