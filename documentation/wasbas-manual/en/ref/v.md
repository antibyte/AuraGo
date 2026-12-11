---
id: reference-v
title: Val to VertexColor
summary: The builtin Val, the prelude types Vec2 and Vec3, and the builtins from VelocityX to VertexColor, with their members, operators and examples.
---

This part of the reference covers the string function `Val` and the two vector types of the prelude, `Vec2` and `Vec3`.
The vector types are available in every program without an import. Each member and each operator is described with an
example. The physics functions `VelocityX`, `VelocityY` and `VelocityZ` and the 3D builtin `VertexColor` follow the
vector types.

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
- In the 3D world of WasBas, `Y` is the height, and `X` and `Z` describe the ground. See [[3d-scenes]].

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

## VelocityX {#ref-velocityx}

{{signatures VelocityX}}

Returns the velocity of a body along the world X axis, in metres per second.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Double`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- In the browser, it is the engine's current velocity. [[SetVelocity]], pushes, gravity and contacts all change it. A
  static body has 0.
- The engine keeps about 7 significant digits.
- The interpreter and the Node model mode return the value of the last `SetVelocity`, and 0 before it.

#### Example
```basic
' Read back the speed of a puck along X
Dim puck As Integer = CreateCylinder()
ScaleEntity puck, 0.3, 0.05, 0.3
AddBody puck, "dynamic", "cylinder", 0.2
SetVelocity puck, 3.5, 0, 0
Print "vx " & VelocityX(puck)
```
```output
vx 3.5
```

#### See also
[[VelocityY]] · [[VelocityZ]] · [[SetVelocity]] · [[Entity.VX]] · [[physics]]

## VelocityY {#ref-velocityy}

{{signatures VelocityY}}

Returns the velocity of a body along the world Y axis, in metres per second. A negative value means it moves down.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Double`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- A body that rests on the ground has a `VelocityY` near 0. Test it before you let a player jump again.
- The interpreter and the Node model mode return the value of the last [[SetVelocity]], and 0 before it.

#### Example
```basic
' A negative y velocity means the body is falling
Dim player As Integer = CreateCube()
PositionEntity player, 0, 5, 0
AddBody player, "dynamic", "box", 70
SetVelocity player, 0, -2, 0
If VelocityY(player) < 0 Then Print "falling" Else Print "rising or resting"
```
```output
falling
```

#### See also
[[VelocityX]] · [[VelocityZ]] · [[BodySleeping]] · [[Entity.VY]]

## VelocityZ {#ref-velocityz}

{{signatures VelocityZ}}

Returns the velocity of a body along the world Z axis, in metres per second. A negative value means it moves along -Z.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Double`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- The interpreter and the Node model mode return the value of the last [[SetVelocity]], and 0 before it.

#### Example
```basic
' A ball rolls away from the camera, along -Z
Dim ball As Integer = CreateSphere()
AddBody ball, "dynamic", "sphere"
SetVelocity ball, 0, 0, -4
Print "vz " & VelocityZ(ball)
```
```output
vz -4
```

```basic runtime-error=5
' A cube without a body has no velocity
Dim cube As Integer = CreateCube()
Print VelocityZ(cube)
```

#### See also
[[VelocityX]] · [[VelocityY]] · [[Entity.VZ]]

## VertexColor {#ref-vertexcolor}

{{signatures VertexColor}}

Sets the colour of one vertex of a mesh from [[CreateMesh]].

#### Parameters
- *mesh* — the handle of a mesh from `CreateMesh`.
- *index* — the index of the vertex that [[AddVertex]] returned, from 0.
- *color* — the colour, for example from [[RGB]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *mesh* is not a live mesh from `CreateMesh`. A copy from
  [[CopyEntity]] is a plain mesh and raises it too.
- Runtime error [[rt9]] (Subscript out of range) when no vertex has that index.

#### Remarks
- New vertices are white. The colour blends smoothly across each triangle from corner to corner.
- The vertex colour is multiplied by the colour of [[EntityColor]], which starts white, so it shows as it is.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A square whose bottom corners are grass green and whose top corners are sky blue
Dim card As Integer = CreateMesh()
Dim a As Integer = AddVertex(card, -1, 0, 0)
Dim b As Integer = AddVertex(card, 1, 0, 0)
Dim c As Integer = AddVertex(card, 1, 2, 0)
Dim d As Integer = AddVertex(card, -1, 2, 0)
AddTriangle card, a, b, c
AddTriangle card, a, c, d
VertexColor card, a, RGB(60, 160, 60)
VertexColor card, b, RGB(60, 160, 60)
VertexColor card, c, RGB(120, 180, 255)
VertexColor card, d, RGB(120, 180, 255)
Print "4 corners, 2 triangles in mesh " & card
```
```output
4 corners, 2 triangles in mesh 1
```

```basic runtime-error=9
' The mesh has the vertices 0 to 2, so index 3 does not exist
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, 0, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1, 0)
VertexColor tri, 3, RGB(255, 0, 0)
```

#### See also
[[AddVertex]] · [[AddTriangle]] · [[CreateMesh]] · [[3d-scenes]]

[[Vec3]] · [[Vec3.X]] · [[Vec3.Y]]
