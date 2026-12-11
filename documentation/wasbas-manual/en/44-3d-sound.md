---
id: 3d-sound
title: Sound in a 3D world
summary: Play sounds from the place of an entity, let them follow it, choose the listener, and stop looping sounds.
---

In a 3D world, a sound comes from somewhere. An engine hums where the car is, and a door creaks on the left. WasBas
plays a sound from the place of an entity. The sound then follows the entity, and it gets quieter with the distance.
Your ears are the *listener*, which is the camera unless you choose another entity. This chapter builds on the sound
effects of chapter [[sound]].

> [!NOTE]
> Only the browser plays sound. The Node runtime has no speaker, and the interpreter and the Node model mode only
> check each call. The handbook has no sound files, so the examples that load one are shown without a run.

## Sounds from a place

```syntax
EmitSound *sound*, *entity* [, *volume*] [, *pitch*] [, *looped*]
```

`EmitSound` plays a sound that [[LoadSound]] has loaded, as a *positional voice* at the entity. The voice starts at
the entity's place in the world and moves with it in each `RenderWorld`. *volume* goes from 0 to 4 and *pitch* from 0.25
to 4, as for [[PlaySound]], and both are 1 when you leave them out. *looped* is `True` for a sound that repeats until
it is stopped, such as an engine. It is `False` when you leave it out.

A sound handle that names no loaded sound, or an entity that is not alive, raises runtime error 5. Positional voices
count towards the 32 voices that can play at once, together with the voices of `PlaySound`.

```basic no-run title="A humming car and its horn"
' The hum loops at the car; Space sounds the horn from the car's place
Dim hum As Integer = LoadSound("assets/hum.wav")
Dim horn As Integer = LoadSound("assets/horn.wav")
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 10
Dim car As Integer = CreateCube()
EmitSound hum, car, 0.8, 1, True
Dim t As Double
Do
    t += DeltaTime()
    PositionEntity car, 8 * Sin(t), 0, 0
    If KeyHit(KEY_SPACE) Then EmitSound horn, car
    RenderWorld
    Flip
Loop
```

The `Entity` class has the member `Emit` for the same call, as in `car.Emit(horn)`.

## How loud a voice is

A voice plays at its full volume up to 3 metres from the listener. Beyond that, the volume is 3 divided by the distance
in metres, so it halves each time the distance doubles. From 200 metres on it stays at 1.5 % of the full volume. The
listener also hears from which side the sound comes, and whether it is in front or behind. The next program computes
the volume for a few distances:

```basic title="How loud a voice is at a distance"
' Full volume up to 3 metres, then 3 / distance, never lower than at 200 metres
Function Loudness(distance As Double) As Double
    Dim d As Double = distance
    If d < 3 Then d = 3
    If d > 200 Then d = 200
    Return 3 / d
End Function

Dim far() As Double = {1, 3, 6, 12, 30, 150}
Dim x As Double
For Each x In far
    Print x & " m: " & CLng(Loudness(x) * 100) & " %"
Next
```
```output
1 m: 100 %
3 m: 100 %
6 m: 50 %
12 m: 25 %
30 m: 10 %
150 m: 2 %
```

## The listener

```syntax
SoundListener *entity*
```

The listener hears from the place of an entity, facing its `-Z`, with its `+Y` up. Each `RenderWorld` moves the
listener there. At first, the listener is the camera of the last `RenderWorld`. `SoundListener` chooses another entity,
for example the player in a game where the camera follows from behind. `SoundListener 0` goes back to the camera. A
handle that is not alive raises runtime error 5. The `Camera3D` class has `Listen()` for the same call.

```basic title="Choosing the listener"
' The player listens; then the camera listens again
Dim cam As Integer = CreateCamera()
Dim player As Integer = CreatePivot()
SoundListener player
SoundListener 0
Print "the camera listens again"
```
```output
the camera listens again
```

## Stopping voices

- [[StopSound]] and [[FreeSound]] stop every voice of a sound, positional voices included.
- [[FreeEntity]] and [[ClearWorld]] stop the looping voices of the freed entities. Their short sounds play to the end
  at the last place of the entity.
- When the program ends normally, every looping voice stops. Short sounds play to their end.

## Impact sounds

The contacts of chapter [[physics]] make good impact sounds. Play one at the first entity of each contact, louder for
a faster impact:

```basic no-run title="A click for each impact"
' The volume grows with the speed of the impact
Dim clack As Integer = LoadSound("assets/clack.wav")
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 3, 8
LookAt cam, 0, 0, 0
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 4, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.5, 0.7
Dim i As Integer
Do
    PhysicsStep
    For i = 0 To CollisionCount() - 1
        If CollisionSpeed(i) > 0.5 Then EmitSound clack, CollisionA(i), CollisionSpeed(i) / 5
    Next
    RenderWorld
    Flip
Loop
```

A volume above 4 is played at 4, so a very hard impact needs no extra check.

## Common mistakes

### A sound handle of 0

0 never names a sound. Keep the handle that `LoadSound` returns:

```basic runtime-error=5 title="A sound that was never loaded"
' Mistake: effect is still 0
Dim box As Integer = CreateCube()
Dim effect As Integer
EmitSound effect, box
```

### A listener that was freed

```basic runtime-error=5 title="A freed listener"
' Mistake: the microphone no longer exists
Dim mic As Integer = CreatePivot()
FreeEntity mic
SoundListener mic
```

Call `SoundListener 0` before you free the listener, or choose another entity.

### A loop that never ends

A looping voice plays until something stops it. When the car leaves the game, free it or stop its sound. Otherwise the
hum stays where the car was last seen.

## Summary

- `EmitSound sound, entity [, volume] [, pitch] [, looped]` plays a sound at an entity, and the sound follows it.
- Full volume up to 3 metres, then 3 divided by the distance, down to 1.5 % at 200 metres.
- The listener is the camera of the last `RenderWorld`, or the entity of `SoundListener`. `SoundListener 0` goes back to
  the camera.
- `StopSound` and `FreeSound` stop positional voices too. `FreeEntity` and `ClearWorld` stop the looping ones, and so
  does the normal end of the program.
- Only the browser plays sound. The Node runtimes and the interpreter only check the calls.

## Exercises

1. How loud is a voice 4.5 metres from the listener, in whole percent? Compute it with a program.
2. Make four pivots 5 metres from the camera: in front, right, behind and left. Play a tick at each, one after another,
   half a second apart.

## Solutions

### Exercise 1

Beyond 3 metres, the volume is 3 divided by the distance:

```basic title="Solution 1: the volume at 4.5 metres"
Print "loudness " & CLng(3 / 4.5 * 100) & " %"
```
```output
loudness 67 %
```

### Exercise 2

The camera stands at (0, 0, 0) and faces `-Z`, so the ticks come from the front, the right, behind and the left:

```basic no-run title="Solution 2: ticks around the listener"
Dim tick As Integer = LoadSound("assets/tick.wav")
Dim cam As Integer = CreateCamera()
Dim marks(0 To 3) As Integer
Dim i As Integer
For i = 0 To 3
    marks(i) = CreatePivot()
Next
PositionEntity marks(0), 0, 0, -5
PositionEntity marks(1), 5, 0, 0
PositionEntity marks(2), 0, 0, 5
PositionEntity marks(3), -5, 0, 0
For i = 0 To 3
    EmitSound tick, marks(i)
    RenderWorld
    Flip
    Sleep 500
Next
```
