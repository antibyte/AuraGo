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

## Bfxr {#ref-bfxr}

{{signatures Bfxr}}

Creates a reusable arcade effect from a preset name.

#### Parameters
- *preset* — case-insensitive effect name.

#### Returns
An `Integer` sound handle.

#### Errors
Runtime error [[rt5]] for an unknown name or an argument outside its range.

#### Remarks
Choose coin, jump, powerup, laser, boom, hurt, select, drop, spark, bounce, warp or chime. Reuse the handle whenever the event occurs.

#### Example
```basic no-run
Dim pickup As Integer = Bfxr("coin")
PlaySound pickup, 0.75, -0.3, 1.2
```

#### See also
[[LoadBfxr]] · [[PlaySound]] · [[FreeSound]] · [[sound]]

## BodyDamping {#ref-bodydamping}

{{signatures BodyDamping}}

Sets how fast a body loses its speed and its spin by itself, as if it moved through air or water.

#### Parameters
- *entity* — the handle of an entity with a body.
- *linear* — how fast the speed fades, a `Double` of 0 or more. 0, the default, keeps the speed.
- *angular* — how fast the spin fades, a `Double` of 0 or more. 0, the default, keeps the spin.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body, or when *linear* or *angular* is below 0.

#### Remarks
- With a damping of 1, a body keeps about a third of its speed after one second. With 5, it stops within a second.
- Damping also works against gravity, so a damped body falls more slowly.
- The interpreter and the Node model mode check the values but do not simulate.

#### Example
```basic
' A crate in water: it slows down fast and hardly spins
Dim crate As Integer = CreateCube()
AddBody crate, "dynamic", "box", 5
BodyDamping crate, 2, 4
Print "crate " & crate & " is damped"
```
```output
crate 1 is damped
```

```basic runtime-error=5
' Damping cannot be negative
Dim crate As Integer = CreateCube()
AddBody crate, "dynamic", "box"
BodyDamping crate, -1, 0
```

#### See also
[[BodyMaterial]] · [[AddBody]] · [[SetVelocity]] · [[physics]]

## BodyMaterial {#ref-bodymaterial}

{{signatures BodyMaterial}}

Sets the friction and the bounce of a body.

#### Parameters
- *entity* — the handle of an entity with a body.
- *friction* — a `Double` of 0 or more. 0 is like ice, the default 0.5 is like wood on wood, and 1 or more grips well.
- *bounce* — a `Double` of 0 or more. 0, the default, does not bounce; 1 bounces back with almost all of the speed.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body, or when *friction* or *bounce* is below
  0.

#### Remarks
- Where two bodies touch, the average of their two values counts. A ball with bounce 1 on a floor with bounce 0 comes
  back with half its speed.
- A bounce above 1 adds speed at every contact, so the body bounces higher and higher.
- Every kind of body has a material, so a static floor can be made slippery too.
- The interpreter and the Node model mode check the values but do not simulate.

#### Example
```basic
' A rubber ball on an icy floor
Dim ice As Integer = CreateCube()
ScaleEntity ice, 10, 0.2, 10
AddBody ice, "static", "box"
BodyMaterial ice, 0.02, 0.5
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 2, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.8, 0.9
Print "materials set"
```
```output
materials set
```

#### See also
[[BodyDamping]] · [[AddBody]] · [[CollisionSpeed]] · [[physics]]

## BodySleeping {#ref-bodysleeping}

{{signatures BodySleeping}}

Returns `True` when a body has come to rest. The physics engine then stops moving it until something wakes it.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Boolean`. A static body always counts as resting.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body.

#### Remarks
- A dynamic body falls asleep after it has lain still for a short time. A push, a new speed, a move with a transform
  builtin, a new gravity or a collision wakes it.
- A game can use it to wait until a thrown dice or a stack of crates has settled.
- The interpreter and the Node model mode always return `False`.

#### Example
```basic
' A new dynamic body is awake
Dim dice As Integer = CreateCube()
AddBody dice, "dynamic", "box"
Print "settled: " & BodySleeping(dice)
```
```output
settled: False
```

#### See also
[[AddBody]] · [[PhysicsStep]] · [[ApplyImpulse]] · [[physics]]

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

## Byte {#ref-byte}

*Type*

```syntax
Dim *name* As Byte [= *value*]
```

An 8-bit whole number without a sign. Its values run from 0 to 255. A new `Byte` variable starts as 0.

#### Remarks
- Arithmetic on two `Byte` values gives a `Byte` and wraps around at the limits: 200 + 100 is 44, and 100 - 200 is
  156. With `Option Checked On`, an overflow raises runtime error [[rt6]] (Overflow) instead. QB programs run checked.
- With a wider type on the other side, the result has the wider type, so a `Byte` times an `Integer` is an `Integer`.
  A `Byte` and an [[SByte]] give a [[Short]], the narrowest type that holds both ranges.
- A constant that fits can be stored in a `Byte`, as in `Dim b As Byte = 200`. An `Integer` variable needs [[CByte]];
  without it the compiler reports [[WB2105]].
- An array of `Byte` takes as much memory per element as an array of `Integer` in this version.
- `Byte`, [[SByte]], [[Short]] and [[UShort]] are the small whole-number types. The other types are described in
  [[types]].

#### Example
```basic
' Byte arithmetic wraps around at 0 and 255; an Integer on one side gives an Integer
Dim a As Byte = 200
Dim b As Byte = 100
Print a + b
Print b - a
Print a * 1000
```
```output
 44
 156
 200000
```

#### See also
[[CByte]] · [[SByte]] · [[Short]] · [[UShort]] · [[Integer]] · [[types]]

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
